export type ContainerType = "BUCKET" | "DRUM" | "BAG";

/**
 * A container as stored. The tare is the raw stored number: the service turns it into a validated quantity
 * when it is read, so a bad stored value is refused rather than used.
 */
export interface Container {
  containerId: string;
  type: ContainerType;
  tag: string;
  tareMg: number;
  isInService: boolean;
}
