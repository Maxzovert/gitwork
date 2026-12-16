"use client";

import { useRouter } from "next/navigation";
import React from "react";
import { useDropzone } from "react-dropzone";
import { Presentation, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlanFeatureGate } from "@/components/plan-feature-gate";
import { uploadFile } from "@/lib/cloudinary";
import { CircularProgressbar, buildStyles } from "react-circular-progressbar";
import { api } from "@/trpc/react";
import useProjects from "@/hooks/use-projects";
import { usePlanEntitlements } from "@/hooks/use-plan-entitlements";
import { requiredPlanForFeature } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useMutation } from "@tanstack/react-query";
import axios from "axios";

type MeetingCardProps = {
  className?: string;
};

const MeetingCard = ({ className }: MeetingCardProps) => {
  const router = useRouter();
  const { project } = useProjects();
  const { entitlements, allows, isFetched } = usePlanEntitlements();
  const meetingsAllowed = allows(entitlements.meetings);
  const [progress, setProgress] = React.useState(0);
  const [isUploading, setIsUploading] = React.useState(false);
  const uploadMeeting = api.project.uploadMeeting.useMutation();

  const processMeeting = useMutation({
    mutationFn: async (data: {
      meetingUrl: string;
      meetingId: string;
      projectId: string;
    }) => {
      const { meetingUrl, meetingId, projectId } = data;
      const response = await axios.post("/api/process-meeting", {
        meetingUrl,
        meetingId,
        projectId,
      });
      return response.data;
    },
  });

  const { getRootProps, getInputProps, open } = useDropzone({
    accept: {
      "audio/*": [".mp3", ".wav", ".m4a", ".ogg", ".webm", ".aac"],
      "video/*": [".mp4", ".webm", ".mov", ".mkv", ".m4v"],
    },
    multiple: false,
    // Meeting recordings are usually video; Cloudinary/AssemblyAI pull audio from them.
    maxSize: 200_000_000,
    noClick: true,
    onDrop: async (acceptedFiles, fileRejections) => {
      if (!project) return;
      if (fileRejections.length) {
        const tooBig = fileRejections.some((r) =>
          r.errors.some((e) => e.code === "file-too-large"),
        );
        toast.error(
          tooBig
            ? "File is too large (max 200MB). Export a shorter clip or compress the recording."
            : "Unsupported file. Use MP4/MOV/WebM video or MP3/WAV/M4A audio.",
        );
        return;
      }
      setIsUploading(true);
      const file = acceptedFiles[0];
      if (!file) return;

      try {
        const downloadUrl = (await uploadFile(
          file as File,
          setProgress,
        )) as string;

        uploadMeeting.mutate(
          {
            projectId: project.id,
            meetingUrl: downloadUrl,
            name: file.name,
          },
          {
            onSuccess: (meeting) => {
              toast.success("Meeting uploaded successfully");
              router.push("/meetings");
              processMeeting.mutateAsync({
                meetingUrl: downloadUrl,
                meetingId: meeting.id,
                projectId: project.id,
              });
            },
            onError: () => {
              toast.error("Failed to upload meeting");
            },
          },
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to upload meeting",
        );
      } finally {
        setIsUploading(false);
      }
    },
  });

  if (isFetched && !meetingsAllowed) {
    return (
      <PlanFeatureGate
        icon={Presentation}
        title="Meetings unlock on Pro"
        description="Upload recordings and extract issues with AI. Upgrade to start meeting analysis."
        requiredPlan={requiredPlanForFeature("meetings")}
        className={cn("h-full min-h-[200px] lg:col-span-2", className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "col-span-1 flex h-full min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#d1cdc7] bg-[#fcfbfa] p-6 transition-colors hover:border-[#141413]/40 hover:bg-white lg:col-span-2",
        className,
      )}
      {...getRootProps()}
    >
      {!isUploading ? (
        <>
          <div className="flex size-11 items-center justify-center rounded-lg bg-[#141413] text-[#f3f0ee]">
            <Presentation className="size-5" />
          </div>
          <h3 className="font-display mt-3 text-base tracking-[-0.02em] text-[#141413]">
            Upload a meeting
          </h3>
          <p className="mt-1.5 max-w-[260px] text-center text-sm leading-relaxed text-[#696969]">
            Drop Zoom/Meet/Teams video (MP4, MOV, WebM) or audio. We
            transcribe it and extract issues.
          </p>
          <div className="mt-4">
            <Button
              disabled={isUploading || !project}
              type="button"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                open();
              }}
            >
              <Upload className="size-4" aria-hidden="true" />
              Choose file
            </Button>
            <input className="hidden" {...getInputProps()} />
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3">
          <div className="size-20">
            <CircularProgressbar
              value={progress}
              text={`${progress}%`}
              styles={buildStyles({
                pathColor: "#141413",
                textColor: "#141413",
                trailColor: "#d1cdc7",
                textSize: "22px",
              })}
            />
          </div>
          <p className="text-sm font-medium text-[#141413]">
            Uploading… {progress}%
          </p>
        </div>
      )}
    </div>
  );
};

export default MeetingCard;
