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
import { HttpStatus } from '@nestjs/common';
import { TestServer } from '@test/.common/TestServer';
import { AuthExpect } from '@test/e2e/expect/AuthExpect';
import { ResponseExpect } from '@test/e2e/expect/ResponseExpect';
import { AuthFixture } from '@test/e2e/fixture/AuthFixture';
import { PostFixture } from '@test/e2e/fixture/PostFixture';
import { UserFixture } from '@test/e2e/fixture/UserFixture';
import * as supertest from 'supertest';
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
      'When author restores a removed %s post, expect its data and visibility to be restored',
      async status => {
        const {executor, accessToken} = await createAuthor();
        const post: Post = await postFixture.insertPost({owner: executor, status, withImage: true});
        const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, executor);

        const removeResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .delete(`/posts/${post.getId()}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(removeResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
        ResponseExpect.data({response: removeResponse.body}, null);

        const removedPost: Optional<Post> = await postRepository.findPost({id: post.getId()}, {includeRemoved: true});
        expect(removedPost!.getRemovedAt()).toBeInstanceOf(Date);
        expect(await postRepository.findPost({id: post.getId()})).toBeUndefined();

        const removedGetResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get(`/posts/${post.getId()}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(removedGetResponse.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
        ResponseExpect.data({response: removedGetResponse.body}, null);
        await expectListVisibility(post, accessToken, false);

        const restoreResponse: supertest.Response = await restorePost(post.getId(), accessToken);

        ResponseExpect.codeAndMessage(restoreResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
        ResponseExpect.data({response: restoreResponse.body}, expectedPostData);

        const restoredPost: Optional<Post> = await postRepository.findPost({id: post.getId()});
        expect(restoredPost).toBeDefined();
        expect(restoredPost!.getRemovedAt()).toBeNull();
        expect(buildExpectedPostDto(restoredPost!, executor)).toEqual(expectedPostData);

        const restoredGetResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
          .get(`/posts/${post.getId()}`)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);

        ResponseExpect.codeAndMessage(restoredGetResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
        ResponseExpect.data({response: restoredGetResponse.body}, expectedPostData);
        await expectListVisibility(post, accessToken, true);

        const repeatedResponse: supertest.Response = await restorePost(post.getId(), accessToken);
        ResponseExpect.codeAndMessage(repeatedResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
        ResponseExpect.data({response: repeatedResponse.body}, expectedPostData);
      }
    );

    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])(
      'When author restores an active %s post, expect success without writing or changing data',
      async status => {
        const {executor, accessToken} = await createAuthor();
        const post: Post = await postFixture.insertPost({owner: executor, status});
        const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, executor);
        const updatePostSpy: jest.SpyInstance = jest.spyOn(postRepository, 'updatePost');

        try {
          const response: supertest.Response = await restorePost(post.getId(), accessToken);

          ResponseExpect.codeAndMessage(response.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
          ResponseExpect.data({response: response.body}, expectedPostData);
          expect(updatePostSpy).not.toHaveBeenCalled();

          const activePost: Optional<Post> = await postRepository.findPost({id: post.getId()});
          expect(activePost!.getRemovedAt()).toBeNull();
          expect(buildExpectedPostDto(activePost!, executor)).toEqual(expectedPostData);
        } finally {
          updatePostSpy.mockRestore();
        }
      }
    );

    test.each([UserRole.ADMIN, UserRole.GUEST])(
      'When %s restores a post, expect an "ACCESS_DENIED_ERROR" response',
      async role => {
        const executor: User = await userFixture.insertUser({role, email: `${v4()}@email.com`, password: v4()});
        const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
        const post: Post = await postFixture.insertPost({owner: executor});
        await postRepository.removePost(post);

        const response: supertest.Response = await restorePost(post.getId(), accessToken);

        ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
        ResponseExpect.data({response: response.body}, null);

        const removedPost: Optional<Post> = await postRepository.findPost({id: post.getId()}, {includeRemoved: true});
        expect(removedPost!.getRemovedAt()!.getTime()).toBe(post.getRemovedAt()!.getTime());
      }
    );

    test.each([false, true])(
      'When author restores another author\'s post (removed: %s), expect an "ACCESS_DENIED_ERROR" response',
      async removed => {
        const {accessToken} = await createAuthor();
        const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
        const post: Post = await postFixture.insertPost({owner, status: PostStatus.PUBLISHED});
        if (removed) {
          await postRepository.removePost(post);
        }
        const expectedPostData: Record<string, unknown> = buildExpectedPostDto(post, owner);

        const response: supertest.Response = await restorePost(post.getId(), accessToken);

        ResponseExpect.codeAndMessage(response.body, {code: Code.ACCESS_DENIED_ERROR.code, message: Code.ACCESS_DENIED_ERROR.message});
        ResponseExpect.data({response: response.body}, null);

        const unchangedPost: Optional<Post> = await postRepository.findPost({id: post.getId()}, {includeRemoved: true});
        expect(unchangedPost!.getRemovedAt()?.getTime() || null).toBe(post.getRemovedAt()?.getTime() || null);
        expect(buildExpectedPostDto(unchangedPost!, owner)).toEqual(expectedPostData);
      }
    );

    test('When access token is not passed, expect an "UNAUTHORIZED_ERROR" response', async () => {
      const {executor} = await createAuthor();
      const post: Post = await postFixture.insertPost({owner: executor});
      await postRepository.removePost(post);

      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${post.getId()}/restore`}, testServer);
    });

    test('When access token is not valid, expect an "UNAUTHORIZED_ERROR" response', async () => {
      const {executor} = await createAuthor();
      const post: Post = await postFixture.insertPost({owner: executor});
      await postRepository.removePost(post);

      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${post.getId()}/restore`}, testServer, v4());
    });

    test('When author restores a nonexistent post, expect an "ENTITY_NOT_FOUND_ERROR" response', async () => {
      const {accessToken} = await createAuthor();

      const response: supertest.Response = await restorePost(v4(), accessToken);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      ResponseExpect.data({response: response.body}, null);
    });

    test('When post id is invalid, expect a "USE_CASE_PORT_VALIDATION_ERROR" response', async () => {
      const {accessToken} = await createAuthor();

      const response: supertest.Response = await restorePost('not-uuid', accessToken);

      expect(response.body.data.context).toBe(RestorePostAdapter.name);
      expect(response.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
      ResponseExpect.codeAndMessage(response.body, {code: Code.USE_CASE_PORT_VALIDATION_ERROR.code, message: Code.USE_CASE_PORT_VALIDATION_ERROR.message});
    });

  });

  async function createAuthor(): Promise<{executor: User, accessToken: string}> {
    const executor: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    const {accessToken} = await AuthFixture.loginUser({id: executor.getId()});
    return {executor, accessToken};
  }

  async function restorePost(postId: string, accessToken: string): Promise<supertest.Response> {
    return supertest(testServer.serverApplication.getHttpServer())
      .post(`/posts/${postId}/restore`)
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
  }

  async function expectListVisibility(post: Post, accessToken: string, restored: boolean): Promise<void> {
    const mineResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts/mine')
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);
    const commonResponse: supertest.Response = await supertest(testServer.serverApplication.getHttpServer())
      .get('/posts')
      .set('x-api-token', accessToken)
      .expect(HttpStatus.OK);

    ResponseExpect.codeAndMessage(mineResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    ResponseExpect.codeAndMessage(commonResponse.body, {code: Code.SUCCESS.code, message: Code.SUCCESS.message});
    const minePosts: PostUseCaseDto[] = mineResponse.body.data.filter((item: PostUseCaseDto) => item.id === post.getId());
    const commonPosts: PostUseCaseDto[] = commonResponse.body.data.filter((item: PostUseCaseDto) => item.id === post.getId());

    expect(minePosts).toHaveLength(restored ? 1 : 0);
    expect(commonPosts).toHaveLength(restored && post.getStatus() === PostStatus.PUBLISHED ? 1 : 0);
  }

});

function buildExpectedPostDto(post: Post, owner: User): Record<string, unknown> {
  const image: Nullable<PostImage> = post.getImage();
  return {
    id         : post.getId(),
    owner      : PostFixture.userToPostOwner(owner),
    image      : image ? {id: image.getId(), url: image.getRelativePath()} : null,
    title      : post.getTitle(),
    content    : post.getContent(),
    status     : post.getStatus(),
    createdAt  : post.getCreatedAt().getTime(),
    editedAt   : post.getEditedAt()?.getTime() || null,
    publishedAt: post.getPublishedAt()?.getTime() || null,
  };
}
