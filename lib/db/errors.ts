export function isDatabaseConnectionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;

  return (
    error.name === "PrismaClientInitializationError" ||
    error.message.includes("Can't reach database server") ||
    error.message.includes("Error querying the database")
  );
}
