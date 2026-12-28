/**
 * The JSON in an answer, or null when the answer is something else: an empty
 * body after a crash, or the "Deploying an update" page while the server
 * restarts. A lost connection still throws, so a caller can tell the two apart
 * and only blame the connection when it was the connection.
 */
export async function readJson<T>(response: Response): Promise<T | null> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
