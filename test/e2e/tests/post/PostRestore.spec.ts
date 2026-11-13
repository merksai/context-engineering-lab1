import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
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
  let request: supertest.SuperTest<supertest.Test>;
  let executor: User;
  let accessToken: string;

  beforeAll(async () => {
    testServer = await TestServer.new();
    userFixture = UserFixture.new(testServer.testingModule);
    postFixture = PostFixture.new(testServer.testingModule);
    postRepository = testServer.testingModule.get(PostDITokens.PostRepository);
    await testServer.serverApplication.init();
    request = supertest(testServer.serverApplication.getHttpServer());
  });

  beforeEach(async () => {
    executor = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
    ({accessToken} = await AuthFixture.loginUser({id: executor.getId()}));
  });

  afterAll(async () => {
    if (testServer) {
      await testServer.serverApplication.close();
    }
  });

  describe('POST /posts/{postId}/restore', () => {
    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('Expect the author to restore a deleted %s post with all data preserved', async status => {
      const post: Post = await postFixture.insertPost({owner: executor, status, withImage: true});
      const originalPost: Post | undefined = await postRepository.findPost({id: post.getId()});
      const originalResponse: supertest.Response = await request.get(`/posts/${post.getId()}`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(originalResponse.body, Code.SUCCESS);

      const removeResponse: supertest.Response = await request.delete(`/posts/${post.getId()}`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(removeResponse.body, Code.SUCCESS);

      const removedResponse: supertest.Response = await request.get(`/posts/${post.getId()}`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(removedResponse.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      for (const path of ['/posts/mine', '/posts']) {
        const response: supertest.Response = await request.get(path)
          .set('x-api-token', accessToken)
          .expect(HttpStatus.OK);
        ResponseExpect.codeAndMessage(response.body, Code.SUCCESS);
        expect(response.body.data).not.toEqual(expect.arrayContaining([expect.objectContaining({id: post.getId()})]));
      }

      const restoreResponse: supertest.Response = await request.post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(restoreResponse.body, Code.SUCCESS);
      ResponseExpect.data({response: restoreResponse.body}, null);

      const restoredResponse: supertest.Response = await request.get(`/posts/${post.getId()}`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(restoredResponse.body, Code.SUCCESS);
      ResponseExpect.data({response: restoredResponse.body}, originalResponse.body.data);
      expect(await postRepository.findPost({id: post.getId()})).toEqual(originalPost);

      const mineResponse: supertest.Response = await request.get('/posts/mine')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(mineResponse.body, Code.SUCCESS);
      expect(mineResponse.body.data).toContainEqual(originalResponse.body.data);

      const commonResponse: supertest.Response = await request.get('/posts')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(commonResponse.body, Code.SUCCESS);
      if (status === PostStatus.PUBLISHED) {
        expect(commonResponse.body.data).toContainEqual(originalResponse.body.data);
      } else {
        expect(commonResponse.body.data).not.toEqual(expect.arrayContaining([expect.objectContaining({id: post.getId()})]));
      }

      const repeatedResponse: supertest.Response = await request.post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);
      ResponseExpect.codeAndMessage(repeatedResponse.body, Code.SUCCESS);
      expect(await postRepository.findPost({id: post.getId()})).toEqual(originalPost);
    });

    test('Expect restoring an active post to succeed without changing data', async () => {
      const post: Post = await postFixture.insertPost({owner: executor, status: PostStatus.PUBLISHED, withImage: true});
      const originalPost: Post | undefined = await postRepository.findPost({id: post.getId()});

      const response: supertest.Response = await request.post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, Code.SUCCESS);
      ResponseExpect.data({response: response.body}, null);
      expect(await postRepository.findPost({id: post.getId()})).toEqual(originalPost);
    });

    test.each([false, true])('Expect restoring another author\'s post to be denied (removed: %s)', async removed => {
      const owner: User = await userFixture.insertUser({role: UserRole.AUTHOR, email: `${v4()}@email.com`, password: v4()});
      const post: Post = await postFixture.insertPost({owner});
      if (removed) {
        await postRepository.removePost(post);
      }
      const originalPost: Post | undefined = await postRepository.findPost({id: post.getId()}, {includeRemoved: true});

      const response: supertest.Response = await request.post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, Code.ACCESS_DENIED_ERROR);
      ResponseExpect.data({response: response.body}, null);
      expect(await postRepository.findPost({id: post.getId()}, {includeRemoved: true})).toEqual(originalPost);
    });

    test.each([UserRole.ADMIN, UserRole.GUEST])('Expect role %s to be denied restoration', async role => {
      const user: User = await userFixture.insertUser({role, email: `${v4()}@email.com`, password: v4()});
      const auth: {accessToken: string} = await AuthFixture.loginUser({id: user.getId()});
      const post: Post = await postFixture.insertPost({owner: user});
      await postRepository.removePost(post);

      const response: supertest.Response = await request.post(`/posts/${post.getId()}/restore`)
        .set('x-api-token', auth.accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, Code.ACCESS_DENIED_ERROR);
      ResponseExpect.data({response: response.body}, null);
      expect(await postRepository.findPost({id: post.getId()})).toBeUndefined();
    });

    test('Expect a missing post to return the existing not found error', async () => {
      const response: supertest.Response = await request.post(`/posts/${v4()}/restore`)
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, {code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      ResponseExpect.data({response: response.body}, null);
    });

    test('Expect an invalid post id to return the existing validation error', async () => {
      const response: supertest.Response = await request.post('/posts/not-uuid/restore')
        .set('x-api-token', accessToken)
        .expect(HttpStatus.OK);

      ResponseExpect.codeAndMessage(response.body, Code.USE_CASE_PORT_VALIDATION_ERROR);
      expect(response.body.data.context).toBe(RestorePostAdapter.name);
      expect(response.body.data.errors.map((error: Record<string, unknown>) => error.property)).toEqual(['postId']);
    });

    test.each([undefined, 'invalid-token'])('Expect a missing or invalid access token (%s) to be rejected', async token => {
      await AuthExpect.unauthorizedError({method: 'post', path: `/posts/${v4()}/restore`}, testServer, token);
    });
  });
});
