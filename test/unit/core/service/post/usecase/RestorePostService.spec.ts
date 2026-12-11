import { Code } from '@core/common/code/Code';
import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { Exception } from '@core/common/exception/Exception';
import { ClassValidationDetails } from '@core/common/util/class-validator/ClassValidator';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { RestorePostUseCase } from '@core/domain/post/usecase/RestorePostUseCase';
import { RestorePostService } from '@core/service/post/usecase/RestorePostService';
import { TypeOrmPostRepositoryAdapter } from '@infrastructure/adapter/persistence/typeorm/repository/post/TypeOrmPostRepositoryAdapter';
import { Test, TestingModule } from '@nestjs/testing';
import { v4 } from 'uuid';

describe('RestorePostService', () => {
  let restorePostService: RestorePostUseCase;
  let postRepository: PostRepositoryPort;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: PostDITokens.RestorePostUseCase,
          useFactory: postRepository => new RestorePostService(postRepository),
          inject: [PostDITokens.PostRepository]
        },
        {
          provide: PostDITokens.PostRepository,
          useClass: TypeOrmPostRepositoryAdapter
        },
      ]
    }).compile();

    restorePostService = module.get<RestorePostUseCase>(PostDITokens.RestorePostUseCase);
    postRepository = module.get<PostRepositoryPort>(PostDITokens.PostRepository);
  });

  test('Expect it restores post and includes removed posts in the lookup', async () => {
    const post: Post = await createPost();
    await post.remove();
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(post);
    const updatePost: jest.SpyInstance = jest.spyOn(postRepository, 'updatePost').mockResolvedValue();

    const payload: RestorePostPort = {executorId: post.getOwner().getId(), postId: post.getId()};
    await restorePostService.execute(payload);

    expect(postRepository.findPost).toHaveBeenCalledWith({id: post.getId()}, {includeRemoved: true});
    expect(post.getRemovedAt()).toBeNull();
    expect(post.getStatus()).toBe(PostStatus.PUBLISHED);
    expect(post.getContent()).toBe('Content');
    expect(updatePost).toHaveBeenCalledWith(post);
  });

  test('When post is not found, expect it throws ENTITY_NOT_FOUND_ERROR', async () => {
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(undefined);

    await expect(restorePostService.execute({executorId: v4(), postId: v4()}))
      .rejects.toMatchObject({code: Code.ENTITY_NOT_FOUND_ERROR.code});
  });

  test('When user restores other people\'s post, expect it throws ACCESS_DENIED_ERROR', async () => {
    const post: Post = await createPost();
    jest.spyOn(postRepository, 'findPost').mockResolvedValue(post);

    try {
      await restorePostService.execute({executorId: v4(), postId: post.getId()});
    } catch (error) {
      const exception: Exception<ClassValidationDetails> = error as Exception<ClassValidationDetails>;
      expect(exception.code).toBe(Code.ACCESS_DENIED_ERROR.code);
    }
  });
});

async function createPost(): Promise<Post> {
  return Post.new({
    owner: await PostOwner.new(v4(), v4(), UserRole.AUTHOR),
    title: 'Post title',
    content: 'Content',
    status: PostStatus.PUBLISHED,
  });
}
