// Retired in v2. Fail closed even if a legacy deployment starts this entry point.
// There is no endpoint which can accept a private PIN, witness or device secret.
console.error("This PIN proving service has been retired. Build the browser assets at the repository root.");
process.exitCode = 1;
