export type RepositoryFindOptions = {
  includeRemoved?: boolean
  limit?: number;
  offset?: number;
  orderByCreatedAtAndIdDesc?: boolean;
};

export type RepositoryUpdateManyOptions = {
  includeRemoved?: boolean
};

export type RepositoryRemoveOptions = {
  disableSoftDeleting? : boolean
};
