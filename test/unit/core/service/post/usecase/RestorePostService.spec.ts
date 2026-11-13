import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Exception } from '@core/common/exception/Exception';
import { Post } from '@core/domain/post/entity/Post';
import { PostImage } from '@core/domain/post/entity/PostImage';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostUseCase } from '@core/domain/post/usecase/RestorePostUseCase';
import { RestorePostService } from '@core/service/post/usecase/RestorePostService';
import { v4 } from 'uuid';

describe('RestorePostService', () => {
  let restorePostService: RestorePostUseCase;
  let postRepository: jest.Mocked<PostRepositoryPort>;

  beforeEach(() => {
    postRepository = {
      findPost: jest.fn(),
      findPosts: jest.fn(),
      addPost: jest.fn(),
      updatePost: jest.fn().mockResolvedValue(undefined),
      updatePosts: jest.fn(),
      removePost: jest.fn(),
    };
    restorePostService = new RestorePostService(postRepository);
  });

  describe('execute', () => {
    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('Expect it restores a removed %s post and preserves every other field', async (status) => {
      const post: Post = await createPost(status, new Date('2026-01-04T00:00:00.000Z'));
      const originalState: Record<string, unknown> = getPostState(post);
      postRepository.findPost.mockResolvedValue(post);

      const result: void = await restorePostService.execute({executorId: post.getOwner().getId(), postId: post.getId()});

      expect(result).toBeUndefined();
      expect(postRepository.findPost).toHaveBeenCalledTimes(1);
      expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
      expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
      expect(postRepository.updatePost).toHaveBeenCalledWith(post);
      expect(getPostState(post)).toEqual({...originalState, removedAt: null});
    });

    test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('When an owned %s post is active, expect no changes or persistence write', async (status) => {
      const post: Post = await createPost(status);
      const originalState: Record<string, unknown> = getPostState(post);
      const restore: jest.SpyInstance<Promise<void>, []> = jest.spyOn(post, 'restore');
      postRepository.findPost.mockResolvedValue(post);

      await expect(restorePostService.execute({executorId: post.getOwner().getId(), postId: post.getId()})).resolves.toBeUndefined();

      expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
      expect(restore).not.toHaveBeenCalled();
      expect(postRepository.updatePost).not.toHaveBeenCalled();
      expect(getPostState(post)).toEqual(originalState);
    });

    test('When restoring the same post twice, expect only one persistence write', async () => {
      const post: Post = await createPost(PostStatus.PUBLISHED, new Date('2026-01-04T00:00:00.000Z'));
      const port: RestorePostPort = {executorId: post.getOwner().getId(), postId: post.getId()};
      postRepository.findPost.mockResolvedValue(post);

      await restorePostService.execute(port);
      const restoredState: Record<string, unknown> = getPostState(post);
      await expect(restorePostService.execute(port)).resolves.toBeUndefined();

      expect(postRepository.findPost).toHaveBeenCalledTimes(2);
      expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
      expect(getPostState(post)).toEqual(restoredState);
    });

    test('When post is missing, expect the not-found error and no persistence write', async () => {
      const port: RestorePostPort = {executorId: v4(), postId: v4()};
      postRepository.findPost.mockResolvedValue(undefined);

      const execution: Promise<void> = restorePostService.execute(port);

      await expect(execution).rejects.toBeInstanceOf(Exception);
      await expect(execution).rejects.toMatchObject({code: Code.ENTITY_NOT_FOUND_ERROR.code, message: 'Post not found.'});
      expect(postRepository.findPost).toHaveBeenCalledWith({id: port.postId}, {includeRemoved: true});
      expect(postRepository.updatePost).not.toHaveBeenCalled();
    });

    test.each([false, true])('When a foreign post has removed state %s, expect access denied without mutations or persistence writes', async (removed) => {
      const removedAt: Date | undefined = removed ? new Date('2026-01-04T00:00:00.000Z') : undefined;
      const post: Post = await createPost(PostStatus.PUBLISHED, removedAt);
      const originalState: Record<string, unknown> = getPostState(post);
      const restore: jest.SpyInstance<Promise<void>, []> = jest.spyOn(post, 'restore');
      postRepository.findPost.mockResolvedValue(post);

      const execution: Promise<void> = restorePostService.execute({executorId: v4(), postId: post.getId()});

      await expect(execution).rejects.toBeInstanceOf(Exception);
      await expect(execution).rejects.toMatchObject({code: Code.ACCESS_DENIED_ERROR.code});
      expect(restore).not.toHaveBeenCalled();
      expect(postRepository.updatePost).not.toHaveBeenCalled();
      expect(getPostState(post)).toEqual(originalState);
    });
  });
});

async function createPost(status: PostStatus, removedAt?: Date): Promise<Post> {
  return Post.new({
    id: v4(),
    owner: await PostOwner.new(v4(), 'Post owner', UserRole.AUTHOR),
    title: 'Post title',
    image: await PostImage.new(v4(), '/relative/post-image.png'),
    content: 'Post content',
    status,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    editedAt: new Date('2026-01-02T00:00:00.000Z'),
    publishedAt: status === PostStatus.PUBLISHED ? new Date('2026-01-03T00:00:00.000Z') : undefined,
    removedAt,
  });
}

function getPostState(post: Post): Record<string, unknown> {
  return {
    id: post.getId(),
    owner: {...post.getOwner()},
    title: post.getTitle(),
    image: post.getImage() ? {...post.getImage()} : null,
    content: post.getContent(),
    status: post.getStatus(),
    createdAt: post.getCreatedAt().getTime(),
    editedAt: post.getEditedAt()?.getTime() ?? null,
    publishedAt: post.getPublishedAt()?.getTime() ?? null,
    removedAt: post.getRemovedAt()?.getTime() ?? null,
  };
}
