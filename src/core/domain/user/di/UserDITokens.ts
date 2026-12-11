export class UserDITokens {
  
  // Use-cases
  
  public static readonly CreateUserUseCase: unique symbol  = Symbol('CreateUserUseCase');
  public static readonly GetUserUseCase: unique symbol     = Symbol('GetUserUseCase');
  public static readonly ExportUserDataUseCase: unique symbol = Symbol('ExportUserDataUseCase');
  public static readonly ChangeUserEmailUseCase: unique symbol = Symbol('ChangeUserEmailUseCase');
  
  // Handlers
  
  public static readonly GetUserPreviewQueryHandler: unique symbol = Symbol('GetUserPreviewQueryHandler');
  
  // Repositories
  
  public static readonly UserRepository: unique symbol  = Symbol('UserRepository');
  
}
