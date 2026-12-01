/**
 * The persistence boundary. Business logic depends on these interfaces, never on Prisma, so the storage can change
 * without touching the domain (data-stack standard).
 */
export interface Repository<TEntity, TId = string> {
  findById(id: TId): Promise<TEntity | null>;
  save(entity: TEntity): Promise<void>;
}

/** For records that are never changed after they are written, such as confirmed weighings. */
export interface AppendOnlyRepository<TEntity, TId = string> {
  findById(id: TId): Promise<TEntity | null>;
  append(entity: TEntity): Promise<void>;
}
