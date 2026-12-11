import { HttpAuth } from '@application/api/http-rest/auth/decorator/HttpAuth';
import { HttpUser } from '@application/api/http-rest/auth/decorator/HttpUser';
import { HttpUserPayload } from '@application/api/http-rest/auth/type/HttpAuthTypes';
import { HttpRestApiModelCreateUserBody } from '@application/api/http-rest/controller/documentation/user/HttpRestApiModelCreateUserBody';
import { HttpRestApiResponseUser } from '@application/api/http-rest/controller/documentation/user/HttpRestApiResponseUser';
import { HttpRestApiModelUserExport } from '@application/api/http-rest/controller/documentation/user/HttpRestApiModelUserExport';
import { CoreApiResponse } from '@core/common/api/CoreApiResponse';
import { UserRole } from '@core/common/enums/UserEnums';
import { UserDITokens } from '@core/domain/user/di/UserDITokens';
import { CreateUserUseCase } from '@core/domain/user/usecase/CreateUserUseCase';
import { UserUseCaseDto } from '@core/domain/user/usecase/dto/UserUseCaseDto';
import { GetPostListUseCase } from '@core/domain/post/usecase/GetPostListUseCase';
import { GetMediaListUseCase } from '@core/domain/media/usecase/GetMediaListUseCase';
import { PostUseCaseDto } from '@core/domain/post/usecase/dto/PostUseCaseDto';
import { MediaUseCaseDto } from '@core/domain/media/usecase/dto/MediaUseCaseDto';
import { PostStatus } from '@core/common/enums/PostEnums';
import { PostDITokens } from '@core/domain/post/di/PostDITokens';
import { MediaDITokens } from '@core/domain/media/di/MediaDITokens';
import { GetPostListAdapter } from '@infrastructure/adapter/usecase/post/GetPostListAdapter';
import { GetMediaListAdapter } from '@infrastructure/adapter/usecase/media/GetMediaListAdapter';
import { FileStorageConfig } from '@infrastructure/config/FileStorageConfig';
import { GetUserUseCase } from '@core/domain/user/usecase/GetUserUseCase';
import { CreateUserAdapter } from '@infrastructure/adapter/usecase/user/CreateUserAdapter';
import { GetUserAdapter } from '@infrastructure/adapter/usecase/user/GetUserAdapter';
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { resolve } from 'url';

@Controller('users')
@ApiTags('users')
export class UserController {
  
  constructor(
    @Inject(UserDITokens.CreateUserUseCase)
    private readonly createUserUseCase: CreateUserUseCase,
    
    @Inject(UserDITokens.GetUserUseCase)
    private readonly getUserUseCase: GetUserUseCase,

    @Inject(PostDITokens.GetPostListUseCase)
    private readonly getPostListUseCase: GetPostListUseCase,

    @Inject(MediaDITokens.GetMediaListUseCase)
    private readonly getMediaListUseCase: GetMediaListUseCase,
  ) {}
  
  @Post('account')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiBody({type: HttpRestApiModelCreateUserBody})
  @ApiResponse({status: HttpStatus.OK, type: HttpRestApiResponseUser})
  public async createAccount(@Body() body: HttpRestApiModelCreateUserBody): Promise<CoreApiResponse<UserUseCaseDto>> {
    const adapter: CreateUserAdapter = await CreateUserAdapter.new({
      firstName  : body.firstName,
      lastName   : body.lastName,
      email      : body.email,
      role       : body.role,
      password   : body.password
    });
    
    const createdUser: UserUseCaseDto = await this.createUserUseCase.execute(adapter);
    
    return CoreApiResponse.success(createdUser);
  }
  
  @Get('me')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @HttpAuth(UserRole.AUTHOR, UserRole.ADMIN, UserRole.GUEST)
  @ApiResponse({status: HttpStatus.OK, type: HttpRestApiResponseUser})
  public async getMe(@HttpUser() httpUser: HttpUserPayload): Promise<CoreApiResponse<UserUseCaseDto>> {
    const adapter: GetUserAdapter = await GetUserAdapter.new({userId: httpUser.id});
    const user: UserUseCaseDto = await this.getUserUseCase.execute(adapter);
    
    return CoreApiResponse.success(user);
  }

  @Get('me/export')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @HttpAuth(UserRole.AUTHOR, UserRole.ADMIN, UserRole.GUEST)
  @ApiQuery({name: 'status', enum: PostStatus, required: false})
  @ApiResponse({status: HttpStatus.OK, type: HttpRestApiModelUserExport})
  public async exportMe(
    @HttpUser() httpUser: HttpUserPayload,
    @Query('status') status: PostStatus,
    @Res({passthrough: true}) response: Response
  ): Promise<CoreApiResponse<unknown>> {
    const user: UserUseCaseDto = await this.getUserUseCase.execute(await GetUserAdapter.new({userId: httpUser.id}));
    const posts: PostUseCaseDto[] = await this.getPostListUseCase.execute(await GetPostListAdapter.new({executorId: httpUser.id, ownerId: httpUser.id, status}));
    const media: MediaUseCaseDto[] = await this.getMediaListUseCase.execute(await GetMediaListAdapter.new({executorId: httpUser.id}));

    posts.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    media.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    const data: HttpRestApiModelUserExport = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: {id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, role: user.role},
      posts: posts.map(post => ({id: post.id, title: post.title, content: post.content, status: post.status, imageId: post.image?.id || null, createdAt: post.createdAt, editedAt: post.editedAt, publishedAt: post.publishedAt})),
      media: media.map(item => ({id: item.id, name: item.name, type: item.type, url: resolve(FileStorageConfig.BASE_PATH, item.url), createdAt: item.createdAt, editedAt: item.editedAt})),
      counts: {posts: posts.length, media: media.length}
    };
    response.header('Content-Type', 'application/json');
    response.header('Content-Disposition', 'attachment; filename="user-export.json"');
    return CoreApiResponse.success(data);
  }
  
}
