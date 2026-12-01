import type {
  ConfigurationRepository,
  StoredConfiguration,
} from "../configuration-repository";

function copyOf(configuration: StoredConfiguration): StoredConfiguration {
  return {
    scales: configuration.scales.map((scale) => ({ ...scale })),
    rule: { ...configuration.rule },
    defaultTolerances: configuration.defaultTolerances.map((tolerance) => ({
      ...tolerance,
    })),
  };
}

/** Test support: an in-memory stand-in for the Prisma repository. */
export class InMemoryConfigurationRepository
  implements ConfigurationRepository
{
  private stored: StoredConfiguration | null = null;
  /** How many times `replace` was called, so a test can show a failed update saved nothing. */
  replaceCount = 0;

  read(): Promise<StoredConfiguration | null> {
    return Promise.resolve(this.stored ? copyOf(this.stored) : null);
  }

  replace(configuration: StoredConfiguration): Promise<void> {
    this.replaceCount += 1;
    this.stored = copyOf(configuration);
    return Promise.resolve();
  }
}
