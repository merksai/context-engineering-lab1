import { HttpRestApiModelChangeUserEmailBody } from '@application/api/http-rest/controller/documentation/user/HttpRestApiModelChangeUserEmailBody';
import { ChangeUserEmailUseCase } from '@core/domain/user/usecase/ChangeUserEmailUseCase';
import { ChangeUserEmailAdapter } from '@infrastructure/adapter/usecase/user/ChangeUserEmailAdapter';
import { HttpAuth } from '@application/api/http-rest/auth/decorator/HttpAuth';
import { HttpUser } from '@application/api/http-rest/auth/decorator/HttpUser';
import { HttpUserPayload } from '@application/api/http-rest/auth/type/HttpAuthTypes';
import { HttpRestApiModelCreateUserBody } from '@application/api/http-rest/controller/documentation/user/HttpRestApiModelCreateUserBody';
import { HttpRestApiResponseUser } from '@application/api/http-rest/controller/documentation/user/HttpRestApiResponseUser';
import { CoreApiResponse } from '@core/common/api/CoreApiResponse';
import { UserRole } from '@core/common/enums/UserEnums';
import { UserDITokens } from '@core/domain/user/di/UserDITokens';
import { CreateUserUseCase } from '@core/domain/user/usecase/CreateUserUseCase';
import { UserUseCaseDto } from '@core/domain/user/usecase/dto/UserUseCaseDto';
import { GetUserUseCase } from '@core/domain/user/usecase/GetUserUseCase';
import { ExportUserDataUseCase } from '@core/domain/user/usecase/ExportUserDataUseCase';
import { UserExportDto } from '@core/domain/user/usecase/dto/UserExportDto';
import { ExportUserDataAdapter } from '@infrastructure/adapter/usecase/user/ExportUserDataAdapter';
import { PostStatus } from '@core/common/enums/PostEnums';
import { CreateUserAdapter } from '@infrastructure/adapter/usecase/user/CreateUserAdapter';
import { GetUserAdapter } from '@infrastructure/adapter/usecase/user/GetUserAdapter';
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { resolve } from 'url';
import { FileStorageConfig } from '@infrastructure/config/FileStorageConfig';
import { ApiBearerAuth, ApiBody, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

@Controller('users')
@ApiTags('users')
export class UserController {

  constructor(
    @Inject(UserDITokens.CreateUserUseCase)
    private readonly createUserUseCase: CreateUserUseCase,

    @Inject(UserDITokens.GetUserUseCase)
    private readonly getUserUseCase: GetUserUseCase,
    @Inject(UserDITokens.ExportUserDataUseCase)
    private readonly exportUserDataUseCase: ExportUserDataUseCase,
    @Inject(UserDITokens.ChangeUserEmailUseCase)
    private readonly changeUserEmailUseCase: ChangeUserEmailUseCase,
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

  @Patch('me/email')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @HttpAuth(UserRole.AUTHOR, UserRole.ADMIN, UserRole.GUEST)
  @ApiBody({type: HttpRestApiModelChangeUserEmailBody})
  @ApiResponse({status: HttpStatus.OK, type: HttpRestApiResponseUser})
  public async changeMyEmail(@HttpUser() user: HttpUserPayload, @Body() body: HttpRestApiModelChangeUserEmailBody): Promise<CoreApiResponse<UserUseCaseDto>> {
    const adapter: ChangeUserEmailAdapter = await ChangeUserEmailAdapter.new({userId: user.id, currentPassword: body.currentPassword, newEmail: body.newEmail});
    const changedUser: UserUseCaseDto = await this.changeUserEmailUseCase.execute(adapter);
    return CoreApiResponse.success(changedUser);
  }

  @Get('me/export')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @HttpAuth(UserRole.AUTHOR, UserRole.ADMIN, UserRole.GUEST)
  @ApiQuery({name: 'status', enum: PostStatus, required: false})
  public async exportMe(@HttpUser() user: HttpUserPayload, @Query() query: {status?: PostStatus}, @Res({passthrough: true}) response: Response): Promise<CoreApiResponse<UserExportDto>> {
    const adapter: ExportUserDataAdapter = await ExportUserDataAdapter.new({userId: user.id, status: query.status});
    const data: UserExportDto = await this.exportUserDataUseCase.execute(adapter);
    data.media.forEach(item => item.url = resolve(FileStorageConfig.BASE_PATH, item.url));
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Content-Disposition', 'attachment; filename="user-export.json"');
    return CoreApiResponse.success(data);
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

}
