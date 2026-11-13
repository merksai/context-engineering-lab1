import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { User } from '@core/domain/user/entity/User';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { v4 } from 'uuid';

describe('Post.Restore independent acceptance', () => {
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

  test('An author restores an own deleted draft or published post without changing its content or status', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});

    for (const status of [PostStatus.DRAFT, PostStatus.PUBLISHED]) {
      const post: Post = await postFixture.insertPost({owner, status, withImage: true});
      const expected: Record<string, unknown> = preservedState(post);
      await postRepository.removePost(post);

      expect(await postRepository.findPost({id: post.getId()})).toBeUndefined();
      expect((await storedPost(post.getId())).getRemovedAt()).toBeInstanceOf(Date);
      const hidden: supertest.Response = await getPost(post.getId(), accessToken);
      expect(hidden.body.code).toBe(Code.ENTITY_NOT_FOUND_ERROR.code);
      const hiddenList: supertest.Response = await getOwnPostList(accessToken);
      expect(hiddenList.body.code).toBe(Code.SUCCESS.code);
      expect(hiddenList.body.data.map((item: {id: string}) => item.id)).not.toContain(post.getId());

      const response: supertest.Response = await restorePost(post.getId(), accessToken);
      expect(response.body.code).toBe(Code.SUCCESS.code);

      const restored: Post = await storedPost(post.getId());
      expect(restored.getRemovedAt()).toBeNull();
      expect(preservedState(restored)).toEqual(expected);
      expect(await postRepository.findPost({id: post.getId()})).toBeDefined();

      const visible: supertest.Response = await getPost(post.getId(), accessToken);
      expect(visible.body.code).toBe(Code.SUCCESS.code);
      expect(visible.body.data).toEqual(expect.objectContaining({
        id: post.getId(), title: post.getTitle(), content: post.getContent(), status
      }));
      const visibleList: supertest.Response = await getOwnPostList(accessToken);
      expect(visibleList.body.code).toBe(Code.SUCCESS.code);
      expect(visibleList.body.data.map((item: {id: string}) => item.id)).toContain(post.getId());
    }
  });

  test('A different author cannot restore a deleted post or change its persisted state', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const otherAuthor: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const {accessToken} = await AuthFixture.loginUser({id: otherAuthor.getId()});
    const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED});
    await postRepository.removePost(post);
    const before: Post = await storedPost(post.getId());

    const response: supertest.Response = await restorePost(post.getId(), accessToken);

    expect(response.body.code).toBe(Code.ACCESS_DENIED_ERROR.code);
    await expectStillDeleted(post.getId(), before);
  });

  test('A valid but absent post id produces the existing not-found code', async () => {
    const author: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const {accessToken} = await AuthFixture.loginUser({id: author.getId()});

    const response: supertest.Response = await restorePost(v4(), accessToken);

    expect(response.body.code).toBe(Code.ENTITY_NOT_FOUND_ERROR.code);
  });

  test('A malformed post id produces the existing input-validation code', async () => {
    const author: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const {accessToken} = await AuthFixture.loginUser({id: author.getId()});

    const response: supertest.Response = await restorePost('not-a-uuid', accessToken);

    expect(response.body.code).toBe(Code.USE_CASE_PORT_VALIDATION_ERROR.code);
  });

  test('Restoring an active own post succeeds repeatedly and leaves it active', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
    const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED});
    const expected: Record<string, unknown> = preservedState(post);
    const expectedEditedAt: number | null = post.getEditedAt()?.getTime() || null;

    for (let attempt: number = 0; attempt < 2; attempt++) {
      const response: supertest.Response = await restorePost(post.getId(), accessToken);
      expect(response.body.code).toBe(Code.SUCCESS.code);
      const active: Post = await storedPost(post.getId());
      expect(active.getRemovedAt()).toBeNull();
      expect(preservedState(active)).toEqual(expected);
      expect(active.getEditedAt()?.getTime() || null).toBe(expectedEditedAt);
    }
    const response: supertest.Response = await getPost(post.getId(), accessToken);
    expect(response.body.code).toBe(Code.SUCCESS.code);
  });

  test('Restoration requires authentication and leaves the deleted post unchanged', async () => {
    const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR});
    const post: Post = await postFixture.insertPost({owner});
    await postRepository.removePost(post);
    const before: Post = await storedPost(post.getId());

    const response: supertest.Response = await restorePost(post.getId());

    expect(response.body.code).toBe(Code.UNAUTHORIZED_ERROR.code);
    await expectStillDeleted(post.getId(), before);
  });

  test('Admin and guest roles cannot restore even their own deleted posts', async () => {
    for (const role of [UserRole.ADMIN, UserRole.GUEST]) {
      const owner: User = await userFixture.insertUser({role});
      const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
      const post: Post = await postFixture.insertPost({owner});
      await postRepository.removePost(post);
      const before: Post = await storedPost(post.getId());

      const response: supertest.Response = await restorePost(post.getId(), accessToken);

      expect(response.body.code).toBe(Code.ACCESS_DENIED_ERROR.code);
      await expectStillDeleted(post.getId(), before);
    }
  });

  async function restorePost(postId: string, accessToken?: string): Promise<supertest.Response> {
    const request: supertest.Test = supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${postId}/restore`);
    if (accessToken) {
      request.set('x-api-token', accessToken);
    }
    return await request.expect(HttpStatus.OK);
  }

  async function getPost(postId: string, accessToken: string): Promise<supertest.Response> {
    return await supertest(testServer.serverApplication.getHttpServer())
      .get(`/posts/${postId}`)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
  }

  async function getOwnPostList(accessToken: string): Promise<supertest.Response> {
    return await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts/mine')
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
  }

  async function storedPost(postId: string): Promise<Post> {
    const post: Post | undefined = await postRepository.findPost({id: postId}, {includeRemoved: true});
    expect(post).toBeDefined();
    return post!;
  }

  async function expectStillDeleted(postId: string, before: Post): Promise<void> {
    const after: Post = await storedPost(postId);
    expect(after.getRemovedAt()).toBeInstanceOf(Date);
    expect(after.getRemovedAt()!.getTime()).toBe(before.getRemovedAt()!.getTime());
    expect(preservedState(after)).toEqual(preservedState(before));
    expect(await postRepository.findPost({id: postId})).toBeUndefined();
  }
});

function preservedState(post: Post): Record<string, unknown> {
  return {
    id: post.getId(),
    ownerId: post.getOwner().getId(),
    title: post.getTitle(),
    content: post.getContent(),
    status: post.getStatus(),
    imageId: post.getImage()?.getId() || null,
    createdAt: post.getCreatedAt().getTime(),
    publishedAt: post.getPublishedAt()?.getTime() || null
  };
}
