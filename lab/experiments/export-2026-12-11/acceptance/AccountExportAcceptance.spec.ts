import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { MediaDITokens } from '@core/domain/media/di/MediaDITokens';
import { Media } from '@core/domain/media/entity/Media';
import { MediaRepositoryPort } from '@core/domain/media/port/persistence/MediaRepositoryPort';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { User } from '@core/domain/user/entity/User';
import { FileStorageConfig } from '@infrastructure/config/FileStorageConfig';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { MediaFixture } from '@test/e2e/fixture/MediaFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { resolve } from 'url';
import { v4 } from 'uuid';

describe('Independent account export acceptance', () => {
  let server: TestServer;
  let users: UserFixture;
  let posts: PostRepositoryPort;
  let media: MediaRepositoryPort;
  let owner: User;
  let stranger: User;
  let token: string;
  let draft: Post;
  let published: Post;
  let removedPost: Post;
  let ownMedia: Media;
  let removedMedia: Media;

  const request = (accessToken?: string, query: Record<string, unknown> = {}) => {
    const req = supertest(server.serverApplication.getHttpServer()).get('/users/me/export').query(query);
    return accessToken ? req.set('x-api-token', accessToken) : req;
  };
  const success = (response: supertest.Response) => {
    expect(response.status).toBe(200);
    expect(response.body).toEqual(expect.objectContaining({code: Code.SUCCESS.code, message: Code.SUCCESS.message, timestamp: expect.any(Number)}));
    return response.body.data;
  };
  beforeAll(async () => {
    server = await TestServer.new();
    await server.serverApplication.init();
    users = UserFixture.new(server.testingModule);
    posts = server.testingModule.get(PostDITokens.PostRepository);
    media = server.testingModule.get(MediaDITokens.MediaRepository);
    owner = await users.insertUser({role: UserRole.AUTHOR});
    stranger = await users.insertUser({role: UserRole.AUTHOR});
    token = (await AuthFixture.loginUser({id: owner.getId()})).accessToken;
    const makePost = async (id: string, createdAt: number, status: PostStatus) => {
      const post = await Post.new({id, owner: PostFixture.userToPostOwner(owner), title: 'Export '+id, content: null, status, createdAt: new Date(createdAt), publishedAt: status === PostStatus.PUBLISHED ? new Date(createdAt+1000) : undefined});
      await posts.addPost(post);
      return post;
    };
    // Same timestamp, reverse insertion order: tests the id tie-breaker.
    published = await makePost('11111111-1111-4111-8111-111111111112', 1600000000000, PostStatus.PUBLISHED);
    draft = await makePost('11111111-1111-4111-8111-111111111111', 1600000000000, PostStatus.DRAFT);
    removedPost = await makePost(v4(), 1600000002000, PostStatus.DRAFT);
    await removedPost.remove(); await posts.updatePost(removedPost);
    await PostFixture.new(server.testingModule).insertPost({owner: stranger});
    ownMedia = await MediaFixture.new(server.testingModule).insertMedia({ownerId: owner.getId()});
    removedMedia = await MediaFixture.new(server.testingModule).insertMedia({ownerId: owner.getId()});
    await removedMedia.remove(); await media.updateMedia(removedMedia);
    await MediaFixture.new(server.testingModule).insertMedia({ownerId: stranger.getId()});
  });
  afterAll(async () => { if (server) await server.serverApplication.close(); });

  test.each([UserRole.AUTHOR, UserRole.ADMIN, UserRole.GUEST])('allows %s to export an empty account', async (role) => {
    const user = await users.insertUser({role});
    const accessToken = (await AuthFixture.loginUser({id: user.getId()})).accessToken;
    const data = success(await request(accessToken));
    expect(data.profile).toEqual({id: user.getId(), firstName: user.getFirstName(), lastName: user.getLastName(), email: user.getEmail(), role});
    expect(data.posts).toEqual([]); expect(data.media).toEqual([]);
    expect(data.counts).toEqual({posts: 0, media: 0});
  });
  test('returns version, fresh ISO date and download headers', async () => {
    const before = Date.now(); const response = await request(token); const data = success(response);
    expect(data.schemaVersion).toBe(1);
    expect(new Date(data.exportedAt).toISOString()).toBe(data.exportedAt);
    expect(Date.parse(data.exportedAt)).toBeGreaterThanOrEqual(before - 1000);
    expect(Date.parse(data.exportedAt)).toBeLessThanOrEqual(Date.now() + 1000);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['content-disposition']).toBe('attachment; filename="user-export.json"');
  });
  test('exports both own active statuses in deterministic order', async () => {
    const data = success(await request(token));
    expect(data.posts.map((p: any) => p.id)).toEqual([draft.getId(), published.getId()]);
    expect(data.posts[0]).toEqual({id: draft.getId(), title: draft.getTitle(), content: null, status: PostStatus.DRAFT, imageId: null, createdAt: 1600000000000, editedAt: null, publishedAt: null});
    expect(data.posts[1].publishedAt).toBe(1600000001000);
    expect(data.counts).toEqual({posts: 2, media: 1});
  });
  test('exports unattached own media with a public URL and no metadata', async () => {
    const data = success(await request(token));
    expect(data.media).toEqual([{id: ownMedia.getId(), name: ownMedia.getName(), type: ownMedia.getType(), url: resolve(FileStorageConfig.BASE_PATH, ownMedia.getMetadata().relativePath), createdAt: ownMedia.getCreatedAt().getTime(), editedAt: ownMedia.getEditedAt()!.getTime()}]);
  });
  test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('filters posts by %s while retaining media', async (status) => {
    const data = success(await request(token, {status}));
    expect(data.posts.map((p: any) => p.id)).toEqual([status === PostStatus.DRAFT ? draft.getId() : published.getId()]);
    expect(data.counts).toEqual({posts: 1, media: 1});
  });
  test('rejects invalid status through the normal error contract', async () => {
    const response = await request(token, {status: 'PRIVATE'});
    expect(response.status).toBe(200); expect(response.body.code).toBe(Code.USE_CASE_PORT_VALIDATION_ERROR.code);
  });
  test('rejects missing and malformed authentication', async () => {
    for (const accessToken of [undefined, 'not-a-token']) {
      const response = await request(accessToken);
      expect(response.status).toBe(200); expect(response.body.code).toBe(Code.UNAUTHORIZED_ERROR.code);
    }
  });
  test('ignores a caller-supplied foreign user id and exposes no secrets', async () => {
    const data = success(await request(token, {userId: stranger.getId()}));
    expect(Object.keys(data).sort()).toEqual(['counts','exportedAt','media','posts','profile','schemaVersion'].sort());
    expect(Object.keys(data.profile).sort()).toEqual(['id','firstName','lastName','email','role'].sort());
    expect(data.profile.id).toBe(owner.getId());
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain(owner.getPassword()); expect(serialized).not.toContain(token);
    expect(serialized).not.toContain(stranger.getId()); expect(serialized).not.toContain('relativePath');
  });
  test('export leaves active and removed records unchanged', async () => {
    const before = JSON.stringify({user: owner, posts: await posts.findPosts({ownerId: owner.getId()}, {includeRemoved: true}), media: await media.findMedias({ownerId: owner.getId()}, {includeRemoved: true})});
    success(await request(token));
    const after = JSON.stringify({user: owner, posts: await posts.findPosts({ownerId: owner.getId()}, {includeRemoved: true}), media: await media.findMedias({ownerId: owner.getId()}, {includeRemoved: true})});
    expect(after).toBe(before);
    expect((await posts.findPost({id: removedPost.getId()}, {includeRemoved: true}))!.getRemovedAt()).not.toBeNull();
    expect((await media.findMedia({id: removedMedia.getId()}, {includeRemoved: true}))!.getRemovedAt()).not.toBeNull();
  });
});
