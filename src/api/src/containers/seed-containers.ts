import type { Container } from "./container";
import type { ContainerRepository } from "./container-repository";

const BUCKET_TARE_MG = 214_000;
const DRUM_TARE_MG = 1_850_000;

function training(
  containerId: string,
  type: Container["type"],
  tareMg: number,
  isInService = true,
): Container {
  return { containerId, type, tag: `CT-${containerId}`, tareMg, isInService };
}

/**
 * TRAINING DATA from the mockup: three buckets of 214 g, two drums of 1.850 kg and one bucket that is out of
 * service, so the refusal can be shown. Tags are `CT-` plus the id; this is not a real label standard.
 */
export const TRAINING_CONTAINERS: readonly Container[] = [
  training("C-09", "BUCKET", BUCKET_TARE_MG),
  training("C-11", "BUCKET", BUCKET_TARE_MG),
  training("C-12", "BUCKET", BUCKET_TARE_MG),
  training("C-13", "BUCKET", BUCKET_TARE_MG, false),
  training("D-03", "DRUM", DRUM_TARE_MG),
  training("D-05", "DRUM", DRUM_TARE_MG),
];

/** Adds the training containers that do not exist yet. Safe to run repeatedly. */
export async function seedContainers({
  containers,
}: {
  containers: ContainerRepository;
}): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  for (const container of TRAINING_CONTAINERS) {
    if (await containers.findById(container.containerId)) {
      skipped += 1;
      continue;
    }
    await containers.save(container);
    created += 1;
  }
  return { created, skipped };
}
