import { UseCaseValidatableAdapter } from '@core/common/adapter/usecase/UseCaseValidatableAdapter';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';
import { Exclude, Expose, plainToClass } from 'class-transformer';
import { IsUUID } from 'class-validator';

@Exclude()
export class RestorePostAdapter extends UseCaseValidatableAdapter implements RestorePostPort {

  @Expose()
  @IsUUID()
  public executorId: string;

  @Expose()
  @IsUUID()
  public postId: string;

  public static async new(payload: RestorePostPort): Promise<RestorePostAdapter> {
    const adapter: RestorePostAdapter = plainToClass(RestorePostAdapter, payload);
    await adapter.validate();

    return adapter;
  }

}
