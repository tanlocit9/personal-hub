const api = '/api/financial'
export async function request(path, options) {
  const response = await fetch(api + path, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw new Error(data.error || `Yêu cầu thất bại (HTTP ${response.status}).`)
  return data
}
