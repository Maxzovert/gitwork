type SignedUploadParams = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  signature: string;
};

async function getSignedUploadParams(): Promise<SignedUploadParams> {
  const response = await fetch("/api/cloudinary/sign", { method: "POST" });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error ?? "Could not authorize upload");
  }
  return (await response.json()) as SignedUploadParams;
}

export async function uploadFile(
  file: File,
  setProgress?: (progress: number) => void,
): Promise<string> {
  // Prefer signed uploads; fall back to unsigned preset only when signing is unavailable.
  let signed: SignedUploadParams | null = null;
  try {
    signed = await getSignedUploadParams();
  } catch {
    signed = null;
  }

  const cloudName =
    signed?.cloudName || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  const folder =
    signed?.folder || process.env.NEXT_PUBLIC_CLOUDINARY_FOLDER;

  if (!cloudName) {
    throw new Error(
      "Cloudinary is not configured. Set NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME.",
    );
  }

  if (!signed && !uploadPreset) {
    throw new Error(
      "Cloudinary uploads require CLOUDINARY_API_KEY/SECRET (signed) or NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET.",
    );
  }

  const formData = new FormData();
  formData.append("file", file);
  if (signed) {
    formData.append("api_key", signed.apiKey);
    formData.append("timestamp", String(signed.timestamp));
    formData.append("signature", signed.signature);
    formData.append("folder", signed.folder);
  } else if (uploadPreset) {
    formData.append("upload_preset", uploadPreset);
    if (folder) formData.append("folder", folder);
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
    );

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && setProgress) {
        setProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const response = JSON.parse(xhr.responseText) as {
          secure_url: string;
        };
        resolve(response.secure_url);
        return;
      }

      let message = `Upload failed with status ${xhr.status}`;
      try {
        const errorBody = JSON.parse(xhr.responseText) as {
          error?: { message?: string };
        };
        if (errorBody.error?.message) {
          message = errorBody.error.message;
        }
      } catch {
        // keep default message
      }

      reject(new Error(message));
    };

    xhr.onerror = () => {
      reject(new Error("Upload failed"));
    };

    xhr.send(formData);
  });
}
