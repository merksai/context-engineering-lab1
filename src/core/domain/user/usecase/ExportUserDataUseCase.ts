import { UseCase } from '@core/common/usecase/UseCase';
import { ExportUserDataPort } from '@core/domain/user/port/usecase/ExportUserDataPort';
import { UserExportDto } from '@core/domain/user/usecase/dto/UserExportDto';
export interface ExportUserDataUseCase extends UseCase<ExportUserDataPort, UserExportDto> {}
