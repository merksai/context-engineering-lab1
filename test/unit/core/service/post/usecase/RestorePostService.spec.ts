import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Post } from '@core/domain/post/entity/Post';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { RestorePostUseCase } from '@core/domain/post/usecase/RestorePostUseCase';
import { RestorePostService } from '@core/service/post/usecase/RestorePostService';
import { TypeOrmPostRepositoryAdapter } from '@infrastructure/adapter/persistence/typeorm/repository/post/TypeOrmPostRepositoryAdapter';
import { v4 } from 'uuid';

describe('RestorePostService', () => {
  let restorePostService: RestorePostUseCase;
  let postRepository: PostRepositoryPort;

  beforeEach(() => {
    postRepository = new TypeOrmPostRepositoryAdapter();
    restorePostService = new RestorePostService(postRepository);
    jest.spyOn(postRepository, 'updatePost').mockResolvedValue(undefined);
  });

  test.each([PostStatus.DRAFT, PostStatus.PUBLISHED])('Expect it restores a removed %s post and preserves its data', async status => {
    const post: Post = await createPost(status);
    const originalData: PostUseCaseDto = PostUseCaseDto.newFromPost(post);
    await post.remove();
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(post);

    await restorePostService.execute({executorId: post.getOwner().getId(), postId: post.getId()});

    expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
    expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
    expect(postRepository.updatePost).toHaveBeenCalledWith(post);
    expect(post.getRemovedAt()).toBeNull();
    expect(PostUseCaseDto.newFromPost(post)).toEqual(originalData);

    await restorePostService.execute({executorId: post.getOwner().getId(), postId: post.getId()});

    expect(postRepository.updatePost).toHaveBeenCalledTimes(1);
    expect(PostUseCaseDto.newFromPost(post)).toEqual(originalData);
  });

  test('Expect restoring an active post succeeds without writing or changing data', async () => {
    const post: Post = await createPost(PostStatus.PUBLISHED);
    const originalData: PostUseCaseDto = PostUseCaseDto.newFromPost(post);
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(post);

    await expect(restorePostService.execute({executorId: post.getOwner().getId(), postId: post.getId()})).resolves.toBeUndefined();

    expect(postRepository.updatePost).not.toHaveBeenCalled();
    expect(post.getRemovedAt()).toBeNull();
    expect(PostUseCaseDto.newFromPost(post)).toEqual(originalData);
  });

  test('Expect a missing post to raise the existing not found error', async () => {
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(undefined);

    await expect(restorePostService.execute({executorId: v4(), postId: v4()})).rejects.toMatchObject({
      code: Code.ENTITY_NOT_FOUND_ERROR.code,
      message: 'Post not found.',
    });

    expect(postRepository.updatePost).not.toHaveBeenCalled();
  });

  test.each([false, true])('Expect restoring another author\'s post to be denied (removed: %s)', async removed => {
    const post: Post = await createPost(PostStatus.PUBLISHED);
    if (removed) {
      await post.remove();
    }
    const removedAt: Date | null = post.getRemovedAt();
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(post);

    await expect(restorePostService.execute({executorId: v4(), postId: post.getId()})).rejects.toMatchObject({
      code: Code.ACCESS_DENIED_ERROR.code,
      message: Code.ACCESS_DENIED_ERROR.message,
    });

    expect(postRepository.updatePost).not.toHaveBeenCalled();
    expect(post.getRemovedAt()).toBe(removedAt);
  });
});

async function createPost(status: PostStatus): Promise<Post> {
  return Post.new({
    owner      : await PostOwner.new(v4(), v4(), UserRole.AUTHOR),
    title      : 'Post title',
    content    : 'Post content',
    status     : status,
    createdAt  : new Date(Date.now() - 3000),
    editedAt   : new Date(Date.now() - 2000),
    publishedAt: status === PostStatus.PUBLISHED ? new Date(Date.now() - 1000) : undefined,
  });
}
