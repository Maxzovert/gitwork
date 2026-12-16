const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

async function main() {
  const c = await p.promoCampaign.findUnique({ where: { id: "default" } });
  console.log(JSON.stringify(c, null, 2));
  if (c) {
    const now = Date.now();
    const open =
      c.enabled &&
      !(c.expiresAt && c.expiresAt.getTime() <= now) &&
      c.claimedCount < c.maxClaims;
    console.log({
      open,
      showLandingWouldBe: c.showLanding && open && c.claimedCount < c.maxClaims,
      expiresAtMs: c.expiresAt ? c.expiresAt.getTime() : null,
      now,
      expired: c.expiresAt ? c.expiresAt.getTime() <= now : false,
    });
  }
}

main()
  .catch((e) => console.error(e))
  .finally(() => p.$disconnect());
