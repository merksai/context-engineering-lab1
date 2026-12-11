import { RepositoryFindOptions } from '@core/common/persistence/RepositoryOptions';
import { Optional } from '@core/common/type/CommonTypes';
import { User } from '@core/domain/user/entity/User';

export type UserRepositoryFindOptions = RepositoryFindOptions & {
  caseInsensitiveEmail?: boolean;
};

export interface UserRepositoryPort {

  findUser(by: {id?: string, email?: string}, options?: UserRepositoryFindOptions): Promise<Optional<User>>;
  
  countUsers(by: {id?: string, email?: string}, options?: RepositoryFindOptions): Promise<number>;
  
  addUser(user: User): Promise<{id: string}>;
  
  updateUser(user: User): Promise<void>;

}
