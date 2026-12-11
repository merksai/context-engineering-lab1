import { PostStatus } from '@core/common/enums/PostEnums';
import { UseCaseValidatableAdapter } from '@core/common/adapter/usecase/UseCaseValidatableAdapter';
import { ExportUserDataPort } from '@core/domain/user/port/usecase/ExportUserDataPort';
import { Exclude, Expose, plainToClass } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
@Exclude()
export class ExportUserDataAdapter extends UseCaseValidatableAdapter implements ExportUserDataPort {
  @Expose() public userId: string;
  @Expose() @IsOptional() @IsEnum(PostStatus) public status?: PostStatus;
  public static async new(payload: ExportUserDataPort): Promise<ExportUserDataAdapter> { const adapter: ExportUserDataAdapter = plainToClass(ExportUserDataAdapter, payload); await adapter.validate(); return adapter; }
}
