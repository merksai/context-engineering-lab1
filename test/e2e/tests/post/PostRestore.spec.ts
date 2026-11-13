import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Nullable, Optional } from '@core/common/type/CommonTypes';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostImage } from '@core/domain/post/entity/PostImage';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { User } from '@core/domain/user/entity/User';
import { RestorePostAdapter } from '@infrastructure/adapter/usecase/post/RestorePostAdapter';
import { FileStorageConfig } from '@infrastructure/config/FileStorageConfig';
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthExpect } from '@test/e2e/expect/AuthExpect';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
import { resolve } from 'url';
import { v4 } from 'uuid';

describe('Post.Restore', () => {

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

  describe('POST /posts/{postId}/restore', () => {

    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])(
      'When author restores a removed %s post, expect visibility and fields to be restored without publishing or editing',
      async (status: PostStatus) => {
        const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
        const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
        const post: Post = await postFixture.insertPost({owner, status, withImage: true});
        const initialState: Record<string, unknown> = buildPostState(post);
        const expectedPost: Record<string, unknown> = buildExpectedPostDto(post, owner);

        const removeResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .delete(`/posts/${post.getId()}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        expectSuccessWithoutData(removeResponse);

        const removedPost: Post = await findPostIncludingRemoved(post.getId());
        expect(removedPost.getRemovedAt()).toBeInstanceOf(Date);
        expect(buildPostState(removedPost)).toEqual({...initialState, removedAt: removedPost.getRemovedAt()?.getTime()});
        expect(await postRepository.findPost({id: post.getId()})).toBeUndefined();

        const hiddenGetResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get(`/posts/${post.getId()}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(hiddenGetResponse.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
        ResponseExpect.data({response: hiddenGetResponse.body}, null);

        await expectPostInList('/posts/mine', accessToken, post.getId(), []);
        await expectPostInList('/posts', accessToken, post.getId(), []);

        const restoreResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .post(`/posts/${post.getId()}/restore`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        expectSuccessWithoutData(restoreResponse);

        const restoredPost: Optional<Post> = await postRepository.findPost({id: post.getId()});
        if (!restoredPost) {
          throw new Error('Expected restored post to be visible in repository.');
        }
        expect(buildPostState(restoredPost)).toEqual(initialState);
        expect(restoredPost.getRemovedAt()).toBeNull();

        const getResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get(`/posts/${post.getId()}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(getResponse.body, Code.SUCCESS);
        ResponseExpect.data({response: getResponse.body}, expectedPost);
        await expectPostInList('/posts/mine', accessToken, post.getId(), [expectedPost]);
        await expectPostInList('/posts', accessToken, post.getId(), status === PostStatus.PUBLISHED ? [expectedPost] : []);

        const repeatResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .post(`/posts/${post.getId()}/restore`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        expectSuccessWithoutData(repeatResponse);
        expect(buildPostState(await findPostIncludingRemoved(post.getId()))).toEqual(initialState);
      }
    );

    test.each([false, true])(
      'When author restores another author\'s post with removed=%s, expect ACCESS_DENIED_ERROR and unchanged post',
      async (removed: boolean) => {
        const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
        const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
        const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
        const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED, withImage: true});

        if (removed) {
          await postRepository.removePost(post);
        }

        const initialState: Record<string, unknown> = buildPostState(await findPostIncludingRemoved(post.getId()));
        const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .post(`/posts/${post.getId()}/restore`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(response.body, Code.ACCESS_DENIED_ERROR);
        ResponseExpect.data({response: response.body}, null);
        expect(buildPostState(await findPostIncludingRemoved(post.getId()))).toEqual(initialState);
      }
    );

    test.each([UserRole.ADMIN, UserRole.GUEST])(
      'When %s restores own removed post, expect ACCESS_DENIED_ERROR and unchanged post',
      async (role: UserRole) => {
        const owner: User = await userFixture.insertUser({role, email: `${v4()}@email.com`, password: v4()});
        const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});
        const post: Post = await postFixture.insertPost({owner});
        await postRepository.removePost(post);

        const initialState: Record<string, unknown> = buildPostState(await findPostIncludingRemoved(post.getId()));
        const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .post(`/posts/${post.getId()}/restore`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(response.body, Code.ACCESS_DENIED_ERROR);
        ResponseExpect.data({response: response.body}, null);
        expect(buildPostState(await findPostIncludingRemoved(post.getId()))).toEqual(initialState);
      }
    );

    test('When post does not exist, expect ENTITY_NOT_FOUND_ERROR', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post(`/posts/${v4()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      ResponseExpect.data({response: response.body}, null);
    });

    test('When post id is malformed, expect USE_CASE_PORT_VALIDATION_ERROR from RestorePostAdapter', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const {accessToken} = await AuthFixture.loginUser({id: owner.getId()});

      const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
        .post('/posts/not-uuid/restore')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, Code.USE_CASE_PORT_VALIDATION_ERROR);
      expect(response.body.data.context).toBe(RestorePostAdapter.name);
      expect(response.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
    });

    test('When access token is missing, expect UNAUTHORIZED_ERROR and unchanged post', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const post: Post = await postFixture.insertPost({owner});
      await postRepository.removePost(post);
      const initialState: Record<string, unknown> = buildPostState(await findPostIncludingRemoved(post.getId()));

      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${post.getId()}/restore`}, testServer);

      expect(buildPostState(await findPostIncludingRemoved(post.getId()))).toEqual(initialState);
    });

    test('When access token is invalid, expect UNAUTHORIZED_ERROR and unchanged post', async () => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const post: Post = await postFixture.insertPost({owner});
      await postRepository.removePost(post);
      const initialState: Record<string, unknown> = buildPostState(await findPostIncludingRemoved(post.getId()));

      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${post.getId()}/restore`}, testServer, v4());

      expect(buildPostState(await findPostIncludingRemoved(post.getId()))).toEqual(initialState);
    });

  });

  async function findPostIncludingRemoved(postId: string): Promise<Post> {
    const post: Optional<Post> = await postRepository.findPost({id: postId}, {includeRemoved: true});
    if (!post) {
      throw new Error('Expected post to exist when including removed posts.');
    }
    return post;
  }

  async function expectPostInList(path: string, accessToken: string, postId: string, expected: Array<Record<string, unknown>>): Promise<void> {
    const response: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get(path)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(response.body, Code.SUCCESS);
    expect(response.body.data.filter((post: PostUseCaseDto) => post.id === postId)).toEqual(expected);
  }

});

function expectSuccessWithoutData(response: supertest.Response): void {
  expect(response.body).toEqual({
    code: Code.SUCCESS.code,
    message: Code.SUCCESS.message,
    timestamp: expect.any(Number),
    data: null
  });
}

function buildExpectedPostDto(post: Post, owner: User): Record<string, unknown> {
  const image: Nullable<PostImage> = post.getImage();

  return {
    id: post.getId(),
    owner: {id: owner.getId(), name: `${owner.getFirstName()} ${owner.getLastName()}`, role: owner.getRole()},
    image: image ? {id: image.getId(), url: resolve(FileStorageConfig.BASE_PATH, image.getRelativePath())} : null,
    title: post.getTitle(),
    content: post.getContent(),
    status: post.getStatus(),
    createdAt: post.getCreatedAt().getTime(),
    editedAt: post.getEditedAt()?.getTime() || null,
    publishedAt: post.getPublishedAt()?.getTime() || null
  };
}

function buildPostState(post: Post): Record<string, unknown> {
  const image: Nullable<PostImage> = post.getImage();

  return {
    id: post.getId(),
    owner: {id: post.getOwner().getId(), name: post.getOwner().getName(), role: post.getOwner().getRole()},
    image: image ? {id: image.getId(), relativePath: image.getRelativePath()} : null,
    title: post.getTitle(),
    content: post.getContent(),
    status: post.getStatus(),
    createdAt: post.getCreatedAt().getTime(),
    editedAt: post.getEditedAt()?.getTime() || null,
    publishedAt: post.getPublishedAt()?.getTime() || null,
    removedAt: post.getRemovedAt()?.getTime() || null
  };
}
