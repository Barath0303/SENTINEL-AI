/** status 0 = network failure (backend offline). `code` = the `error` field of the response body. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string | null,
    message: string,
  ) {
    super(message);
  }
}
