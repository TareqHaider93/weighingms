export type Role = "OPERATOR" | "SUPERVISOR";

/** A person who can sign in. The PIN is stored only as a hash. */
export interface Operator {
  operatorId: string;
  name: string;
  badgeId: string;
  role: Role;
  pinHash: string;
  active: boolean;
}

/** Who a valid session belongs to. Carries nothing secret. */
export interface Principal {
  operatorId: string;
  name: string;
  role: Role;
  sessionId: string;
}
