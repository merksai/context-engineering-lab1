import 'reflect-metadata';
import { PostStatus } from '@core/common/enums/PostEnums';
import { RepositoryFindOptions } from '@core/common/persistence/RepositoryOptions';
import { TypeOrmMedia } from '@infrastructure/adapter/persistence/typeorm/entity/media/TypeOrmMedia';
import { TypeOrmPost } from '@infrastructure/adapter/persistence/typeorm/entity/post/TypeOrmPost';
import { TypeOrmUser } from '@infrastructure/adapter/persistence/typeorm/entity/user/TypeOrmUser';
import { TypeOrmPostRepositoryAdapter } from '@infrastructure/adapter/persistence/typeorm/repository/post/TypeOrmPostRepositoryAdapter';
import { Connection, SelectQueryBuilder } from 'typeorm';

class QueryBuilderConnection extends Connection {

  public prepareMetadata(): void {
    this.buildMetadatas();
  }

}

describe('TypeOrmPostRepositoryAdapter', () => {
  let connection: QueryBuilderConnection;
  let repository: TypeOrmPostRepositoryAdapter;
  let query: SelectQueryBuilder<TypeOrmPost>;

  beforeAll(() => {
    connection = new QueryBuilderConnection({
      type: 'postgres',
      entities: [TypeOrmPost, TypeOrmUser, TypeOrmMedia]
    });
    connection.prepareMetadata();
  });

  beforeEach(() => {
    repository = new TypeOrmPostRepositoryAdapter();
    query = connection.createQueryBuilder(TypeOrmPost, 'post');
    jest.spyOn(repository, 'createQueryBuilder').mockReturnValue(query);
    jest.spyOn(query, 'getMany').mockResolvedValue([]);
  });

  describe('findPosts', () => {
    test.each<{
      description: string;
      options: RepositoryFindOptions;
      limit?: number;
      offset?: number;
    }>([
      {description: 'limit and offset', options: {limit: 3, offset: 7}, limit: 3, offset: 7},
      {description: 'limit alone', options: {limit: 3}, limit: 3},
      {description: 'offset alone', options: {offset: 7}, offset: 7},
      {description: 'zero limit and offset', options: {limit: 0, offset: 0}, limit: 0, offset: 0}
    ])('applies $description with stable ordering to the filtered query', async ({options, limit, offset}) => {
      await repository.findPosts({ownerId: 'owner-id', status: PostStatus.PUBLISHED}, options);

      const [sql, parameters]: [string, unknown[]] = query.getQueryAndParameters();

      expect(sql).toContain('WHERE "post"."ownerId" = $1 AND "post"."status" = $2 AND "post"."removedAt" IS NULL');
      expect(parameters).toEqual(['owner-id', PostStatus.PUBLISHED]);
      expect(sql).toContain('LEFT JOIN "user" "owner"');
      expect(sql).toContain('LEFT JOIN "media" "image"');
      expect(sql).toContain('ORDER BY "post"."createdAt" DESC, "post"."id" DESC');
      expect(query.expressionMap.limit).toBe(limit);
      expect(query.expressionMap.offset).toBe(offset);
      if (limit) {
        expect(sql).toContain(` LIMIT ${limit}`);
      } else {
        expect(sql).not.toContain(' LIMIT ');
      }
      if (offset) {
        expect(sql).toContain(` OFFSET ${offset}`);
      } else {
        expect(sql).not.toContain(' OFFSET ');
      }
      expect(query.getMany).toHaveBeenCalledTimes(1);
    });

    test('preserves the unpaginated list without a limit, offset or ordering', async () => {
      await repository.findPosts({});
      const [sql, parameters]: [string, unknown[]] = query.getQueryAndParameters();

      expect(sql).toContain('WHERE "post"."removedAt" IS NULL');
      expect(parameters).toEqual([]);
      expect(sql).not.toContain(' LIMIT ');
      expect(sql).not.toContain(' OFFSET ');
      expect(sql).not.toContain(' ORDER BY ');
      expect(query.expressionMap.limit).toBeUndefined();
      expect(query.expressionMap.offset).toBeUndefined();
    });
  });
});
