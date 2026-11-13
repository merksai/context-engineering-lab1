import { TransactionalUseCase } from '@core/common/usecase/TransactionalUseCase';
import { RestorePostPort } from '@core/domain/post/port/usecase/RestorePostPort';

export interface RestorePostUseCase extends TransactionalUseCase<RestorePostPort, void> {}
