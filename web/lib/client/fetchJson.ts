/** Fetches JSON and throws a friendly Error on non-JSON responses or non-2xx statuses. */
export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!(res.headers.get('content-type') ?? '').includes('application/json')) {
    throw new Error('Server error, please try again');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong');
  return data as T;
}
