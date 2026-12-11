import { UseCaseValidatableAdapter } from '@core/common/adapter/usecase/UseCaseValidatableAdapter';
import { ChangeUserEmailPort } from '@core/domain/user/port/usecase/ChangeUserEmailPort';
import { Exclude, Expose, plainToClass } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

@Exclude()
export class ChangeUserEmailAdapter extends UseCaseValidatableAdapter implements ChangeUserEmailPort {
  @Expose()
  @IsString()
  @IsNotEmpty()
  public userId: string;

  @Expose()
  @IsString()
  @IsNotEmpty()
  public currentPassword: string;

  @Expose()
  @IsEmail()
  @IsNotEmpty()
  public newEmail: string;

  public static async new(payload: ChangeUserEmailPort): Promise<ChangeUserEmailAdapter> {
    const adapter: ChangeUserEmailAdapter = plainToClass(ChangeUserEmailAdapter, {
      ...payload,
      newEmail: typeof payload.newEmail === 'string' ? payload.newEmail.trim().toLowerCase() : payload.newEmail,
    });
    await adapter.validate();
    return adapter;
  }
}
