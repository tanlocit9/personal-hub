import { useState, useEffect } from 'react'
import { request } from './request.js'

export function Upcoming({ revision }) {
  const [rows, change] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    request('/due', { signal: controller.signal })
      .then(change)
      .catch((e) => {
        if (e.name !== 'AbortError') change(false)
      })
    return () => controller.abort()
  }, [revision])
  if (rows === false) return <p role="alert">Chưa tải được hạn thanh toán.</p>
  if (!rows?.length) return null
  return (
    <details className="panel fold">
      <summary>{rows.length} sao kê đến hạn trong 30 ngày</summary>
      <p>
        Dư nợ theo sao kê. Đối chiếu khoản đã trả hoặc thư trùng trước khi cập
        nhật nợ.
      </p>
      {rows.map(({ bank, due, total, minimum }, i) => (
        <p key={i}>
          <strong>
            {due} · {bank?.toUpperCase()}
          </strong>{' '}
          · {total.toLocaleString('vi-VN')} đ{' '}
          {minimum != null &&
            ' · Tối thiểu ' + minimum.toLocaleString('vi-VN') + ' đ'}
        </p>
      ))}
    </details>
  )
}
