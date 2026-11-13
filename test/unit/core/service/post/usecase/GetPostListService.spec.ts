import { PostStatus } from '@core/common/enums/PostEnums';
import { UserRole } from '@core/common/enums/UserEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { Post } from '@core/domain/post/entity/Post';
import { PostOwner } from '@core/domain/post/entity/PostOwner';
import { PostRepositoryPort } from '@core/domain/post/port/persistence/PostRepositoryPort';
import { GetPostListPort } from '@core/domain/post/port/usecase/GetPostListPort';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { GetPostListUseCase } from '@core/domain/post/usecase/GetPostListUseCase';
import { GetPostListService } from '@core/service/post/usecase/GetPostListService';
import { TypeOrmPostRepositoryAdapter } from '@infrastructure/adapter/persistence/typeorm/repository/post/TypeOrmPostRepositoryAdapter';
import { Test, TestingModule } from '@nestjs/testing';
import { v4 } from 'uuid';

describe('GetPostListService', () => {
  let getPostListService: GetPostListUseCase;
  let postRepository: PostRepositoryPort;
  
  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: PostDITokens.GetPostListUseCase,
          useFactory: (postRepository) => new GetPostListService(postRepository),
          inject: [PostDITokens.PostRepository]
        },
        {
          provide: PostDITokens.PostRepository,
          useClass: TypeOrmPostRepositoryAdapter
        }
      ]
    }).compile();
  
    getPostListService = module.get<GetPostListUseCase>(PostDITokens.GetPostListUseCase);
    postRepository = module.get<PostRepositoryPort>(PostDITokens.PostRepository);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });
  
  describe('execute', () => {
  
    test('Expect it returns post list', async () => {
      const mockPost: Post = await createPost();
      
      jest.spyOn(postRepository, 'findPosts').mockImplementation(async () => [mockPost]);
      
      const expectedPostUseCaseDto: PostUseCaseDto = await PostUseCaseDto.newFromPost(mockPost);
  
      const getPostListPort: GetPostListPort = {executorId: mockPost.getOwner().getId()};
      const resultPostUseCaseDtos: PostUseCaseDto[] = await getPostListService.execute(getPostListPort);
  
      expect(resultPostUseCaseDtos.length).toBe(1);
      expect(resultPostUseCaseDtos[0]).toEqual(expectedPostUseCaseDto);
    });

    test('Expect owner and status filters and pagination to be passed to the repository', async () => {
      const ownerId: string = v4();
      jest.spyOn(postRepository, 'findPosts').mockResolvedValue([]);

      const result: PostUseCaseDto[] = await getPostListService.execute({
        executorId: ownerId,
        ownerId,
        status: PostStatus.DRAFT,
        page: 3,
        limit: 2,
      });

      expect(postRepository.findPosts).toHaveBeenCalledWith({ownerId, status: PostStatus.DRAFT}, {limit: 2, offset: 4});
      expect(result).toEqual([]);
    });

    test.each([
      {pagination: {page: 2}, expected: {limit: 20, offset: 20}},
      {pagination: {limit: 5}, expected: {limit: 5, offset: 0}},
      {pagination: {page: 1, limit: 100}, expected: {limit: 100, offset: 0}},
    ])('Expect pagination defaults for $pagination', async ({pagination, expected}) => {
      const ownerId: string = v4();
      jest.spyOn(postRepository, 'findPosts').mockResolvedValue([]);

      await getPostListService.execute({executorId: ownerId, ownerId, ...pagination});

      expect(postRepository.findPosts).toHaveBeenCalledWith({ownerId, status: undefined}, expected);
    });

    test('Expect the public list to remain unpaginated and filtered by published status', async () => {
      jest.spyOn(postRepository, 'findPosts').mockResolvedValue([]);

      await getPostListService.execute({executorId: v4(), status: PostStatus.PUBLISHED});

      expect(postRepository.findPosts).toHaveBeenCalledWith({ownerId: undefined, status: PostStatus.PUBLISHED}, undefined);
    });
    
  });
  
});

async function createPost(): Promise<Post> {
  return Post.new({
    owner : await PostOwner.new(v4(), v4(), UserRole.AUTHOR),
    title : 'Post title',
  });
}
