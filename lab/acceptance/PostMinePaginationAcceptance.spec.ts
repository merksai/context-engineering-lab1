import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthExpect } from '@test/e2e/expect/AuthExpect';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { v4 } from 'uuid';

jest.setTimeout(30000);

describe('Post.MinePagination.Acceptance', () => {
  let testServer: TestServer;
  let userFixture: UserFixture;
  let postFixture: PostFixture;
  let postRepository: PostRepositoryPort;

  beforeAll(async () => {
    testServer = await TestServer.new();
    userFixture = UserFixture.new(testServer.testingModule);
    postFixture = PostFixture.new(testServer.testingModule);
    postRepository = testServer.testingModule.get(PostDITokens.PostRepository);
    await testServer.serverApplication.init();
  });

  afterAll(async () => {
    if (testServer) {
      await testServer.serverApplication.close();
    }
  });

  test('defaults to page 1 and limit 20, with both statuses and only the current author nonremoved posts', async () => {
    const {user, accessToken} = await login();
    const other: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const ownPosts: Post[] = [];
    for (let index: number = 0; index < 24; index++) {
      ownPosts.push(await insertDatedPost({
        owner: user,
        createdAt: at(index),
        status: index % 2 === 0 ? PostStatus.DRAFT : PostStatus.PUBLISHED,
      }));
    }
    await insertDatedPost({owner: other, createdAt: at(100), status: PostStatus.PUBLISHED});
    await insertDatedPost({owner: other, createdAt: at(101), status: PostStatus.DRAFT});
    await insertDatedPost({owner: user, createdAt: at(102), removedAt: at(103)});
    await insertDatedPost({owner: user, createdAt: at(104), status: PostStatus.PUBLISHED, removedAt: at(105)});

    const response: supertest.Response = await getMine(accessToken);
    const expected: Post[] = ownPosts.slice().reverse().slice(0, 20);
    expect(successIds(response)).toEqual(expected.map(post => post.getId()));
    expect(new Set(response.body.data.map((post: PostUseCaseDto) => post.status)))
      .toEqual(new Set([PostStatus.DRAFT, PostStatus.PUBLISHED]));
    expect(successIds(await getMine(accessToken, {page: '2'})))
      .toEqual(ownPosts.slice().reverse().slice(20).map(post => post.getId()));
    expect(successIds(await getMine(accessToken, {limit: '3'})))
      .toEqual(expected.slice(0, 3).map(post => post.getId()));
    expect(successIds(await getMine(accessToken, {limit: '100'}))).toHaveLength(24);
    expect(response.body.data[0]).toEqual({
      id: expected[0].getId(),
      owner: {id: user.getId(), name: PostFixture.userToPostOwner(user).getName(), role: UserRole.AUTHOR},
      image: null,
      title: expected[0].getTitle(),
      content: expected[0].getContent(),
      status: expected[0].getStatus(),
      createdAt: expected[0].getCreatedAt().getTime(),
      editedAt: null,
      publishedAt: expected[0].getPublishedAt()?.getTime(),
    });
  });

  test('uses the requested page and limit in the database query and returns an empty page past the end', async () => {
    const {user, accessToken} = await login();
    const posts: Post[] = [];
    for (let index: number = 0; index < 9; index++) {
      posts.push(await insertDatedPost({owner: user, createdAt: at(index)}));
    }

    const queries: Array<{sql: string, parameters?: unknown[]}> = [];
    const querySpy: jest.SpyInstance = jest.spyOn(testServer.dbConnection.logger, 'logQuery')
      .mockImplementation((sql: string, parameters?: unknown[]) => {
        queries.push({sql, parameters});
      });
    let response: supertest.Response;
    try {
      response = await getMine(accessToken, {page: '2', limit: '3'});
    } finally {
      querySpy.mockRestore();
    }

    const boundedPostQuery: boolean = queries.some(query =>
      /^\s*SELECT\b/i.test(query.sql)
      && /\bFROM\s+(?:"[^\"]+"\.)?"?post"?(?:\s|$)/i.test(query.sql)
      && hasSqlNumber(query.sql, query.parameters, 'LIMIT', 3)
      && hasSqlNumber(query.sql, query.parameters, 'OFFSET', 3)
    );
    expect(boundedPostQuery).toBe(true);
    expect(successIds(response)).toEqual(posts.slice().reverse().slice(3, 6).map(post => post.getId()));
    expect(successIds(await getMine(accessToken, {page: '4', limit: '3'}))).toEqual([]);
  });

  test('filters each status before pagination, excluding other authors and removed posts before counting the page', async () => {
    const {user, accessToken} = await login();
    const other: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const draftPosts: Post[] = [];
    const publishedPosts: Post[] = [];
    for (let index: number = 0; index < 12; index++) {
      const status: PostStatus = index % 2 === 0 ? PostStatus.DRAFT : PostStatus.PUBLISHED;
      const post: Post = await insertDatedPost({owner: user, createdAt: at(index), status});
      (status === PostStatus.DRAFT ? draftPosts : publishedPosts).push(post);
    }
    for (const status of [PostStatus.DRAFT, PostStatus.PUBLISHED]) {
      await insertDatedPost({owner: other, createdAt: at(100), status});
      await insertDatedPost({owner: user, createdAt: at(101), status, removedAt: at(102)});
      const matching: Post[] = status === PostStatus.DRAFT ? draftPosts : publishedPosts;
      const response: supertest.Response = await getMine(accessToken, {page: '2', limit: '2', status});
      expect(successIds(response)).toEqual(matching.slice().reverse().slice(2, 4).map(post => post.getId()));
      expect(response.body.data.every((post: PostUseCaseDto) => post.status === status)).toBe(true);
    }
  });

  test('orders by createdAt descending then id descending, including deterministic ties across pages', async () => {
    const {user, accessToken} = await login();
    const prefix: string = v4().slice(0, 24);
    const low: Post = await insertDatedPost({owner: user, createdAt: at(5), id: `${prefix}000000000001`});
    const high: Post = await insertDatedPost({owner: user, createdAt: at(5), id: `${prefix}000000000003`});
    const middle: Post = await insertDatedPost({owner: user, createdAt: at(5), id: `${prefix}000000000002`});
    const older: Post = await insertDatedPost({owner: user, createdAt: at(4)});
    const newer: Post = await insertDatedPost({owner: user, createdAt: at(6)});

    const firstPage: string[] = successIds(await getMine(accessToken, {page: '1', limit: '2'}));
    const secondPage: string[] = successIds(await getMine(accessToken, {page: '2', limit: '2'}));
    const thirdPage: string[] = successIds(await getMine(accessToken, {page: '3', limit: '2'}));
    expect([...firstPage, ...secondPage, ...thirdPage])
      .toEqual([newer, high, middle, low, older].map(post => post.getId()));
    expect(successIds(await getMine(accessToken, {page: '2', limit: '2'}))).toEqual(secondPage);
  });

  test('rejects zero, negative, fractional and invalid pages with the existing validation error envelope', async () => {
    const {accessToken} = await login();
    await expectInvalidQueries(accessToken, 'page', ['0', '-1', '1.5', 'not-a-number']);
  });

  test('rejects zero, negative, over-100, fractional and invalid limits with the existing validation error envelope', async () => {
    const {accessToken} = await login();
    await expectInvalidQueries(accessToken, 'limit', ['0', '-1', '101', '2.5', 'not-a-number']);
  });

  test('rejects invalid status values with body code 1002', async () => {
    const {accessToken} = await login();
    await expectInvalidQueries(accessToken, 'status', ['OTHER', 'draft', '']);
  });

  test('preserves author-only authorization and requires a valid access token', async () => {
    const author: {user: User, accessToken: string} = await login();
    expect(successIds(await getMine(author.accessToken))).toEqual([]);
    for (const role of [UserRole.ADMIN, UserRole.GUEST]) {
      const {accessToken} = await login(role);
      const response: supertest.Response = await getMine(accessToken, {page: '1', limit: '1', status: PostStatus.DRAFT});
      ResponseExpect.codeAndMessage(response.body, Code.ACCESS_DENIED_ERROR);
      ResponseExpect.data({response: response.body}, null);
    }
    await AuthExpect.unauthorizedError({method: 'get', path: '/posts/mine?page=1&limit=1'}, testServer);
    await AuthExpect.unauthorizedError({method: 'get', path: '/posts/mine?page=1&limit=1'}, testServer, v4());
  });

  test('keeps GET /posts published-only, unpaginated, author-filtered and accessible to guests', async () => {
    const {user} = await login();
    const other: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const guest: {user: User, accessToken: string} = await login(UserRole.GUEST);
    const published: Post[] = [];
    for (let index: number = 0; index < 22; index++) {
      published.push(await insertDatedPost({owner: user, createdAt: at(index), status: PostStatus.PUBLISHED}));
    }
    const otherPublished: Post = await postFixture.insertPost({owner: other, status: PostStatus.PUBLISHED, withImage: false});
    const ownDraft: Post = await postFixture.insertPost({owner: user, status: PostStatus.DRAFT, withImage: false});
    const removed: Post = await insertDatedPost({owner: user, createdAt: at(100), status: PostStatus.PUBLISHED, removedAt: at(101)});

    const scoped: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts')
      .query({authorId: user.getId(), page: '2', limit: '1', status: PostStatus.DRAFT})
      .set('x-api-token', guest.accessToken)
      .expect(HttpStatus.OK);
    expect(successIds(scoped).sort()).toEqual(published.map(post => post.getId()).sort());
    expect(scoped.body.data.every((post: PostUseCaseDto) => post.status === PostStatus.PUBLISHED)).toBe(true);

    const common: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts')
      .set('x-api-token', guest.accessToken)
      .expect(HttpStatus.OK);
    const relevantIds: string[] = [...published, otherPublished, ownDraft, removed].map(post => post.getId());
    expect(successIds(common).filter(id => relevantIds.includes(id)).sort())
      .toEqual([...published, otherPublished].map(post => post.getId()).sort());
  });

  async function login(role: UserRole = UserRole.AUTHOR): Promise<{user: User, accessToken: string}> {
    const user: User = await userFixture.insertUser({role});
    const {accessToken} = await AuthFixture.loginUser({id: user.getId()});
    return {user, accessToken};
  }

  async function insertDatedPost(payload: {
    owner: User,
    createdAt: Date,
    status?: PostStatus,
    id?: string,
    removedAt?: Date,
  }): Promise<Post> {
    const post: Post = await Post.new({
      ...payload,
      owner: PostFixture.userToPostOwner(payload.owner),
      title: v4(),
      content: v4(),
      publishedAt: payload.status === PostStatus.PUBLISHED ? payload.createdAt : undefined,
    });
    await postRepository.addPost(post);
    return post;
  }

  async function getMine(accessToken: string, query: Record<string, string> = {}): Promise<supertest.Response> {
    return supertest(testServer.serverApplication.getHttpServer())
      .get('/posts/mine')
      .query(query)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
  }

  async function expectInvalidQueries(accessToken: string, property: string, values: string[]): Promise<void> {
    const responses: supertest.Response[] = [];
    for (const value of values) {
      responses.push(await getMine(accessToken, {[property]: value}));
    }
    expect(responses.map(response => response.body.code)).toEqual(values.map(() => 1002));
    for (const response of responses) {
      ResponseExpect.codeAndMessage(response.body, Code.USE_CASE_PORT_VALIDATION_ERROR);
      expect(response.body.timestamp).toEqual(expect.any(Number));
    }
  }
});

function at(seconds: number): Date {
  return new Date(Date.UTC(2020, 0, 1) + seconds * 1000);
}

function successIds(response: supertest.Response): string[] {
  ResponseExpect.codeAndMessage(response.body, Code.SUCCESS);
  expect(response.body.timestamp).toEqual(expect.any(Number));
  expect(Array.isArray(response.body.data)).toBe(true);
  return response.body.data.map((post: PostUseCaseDto) => post.id);
}

function hasSqlNumber(sql: string, parameters: unknown[] | undefined, keyword: 'LIMIT' | 'OFFSET', expected: number): boolean {
  const match: RegExpMatchArray | null = sql.match(new RegExp(`\\b${keyword}\\s+(\\$\\d+|\\d+)\\b`, 'i'));
  if (!match) {
    return false;
  }
  const value: unknown = match[1].startsWith('$')
    ? parameters?.[Number(match[1].slice(1)) - 1]
    : match[1];
  return Number(value) === expected;
}
