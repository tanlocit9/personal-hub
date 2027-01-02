import {
  cloneElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import './help.css'

const terms = {
  DCA: 'Dollar-Cost Averaging là cách đầu tư định kỳ theo ngân sách. Số cổ phiếu ước tính ở đây được làm tròn xuống theo lô 100.',
  'Gốc đã trả':
    'Phần tiền trả nợ làm giảm dư nợ, tính theo sức mua hôm nay. Khoản này làm tăng tài sản ròng.',
  'Lãi đã trả':
    'Chi phí lãi vay ước tính theo dư nợ giảm dần. Mức góp đã trừ phần này.',
  'Giảm nợ do lạm phát':
    'Chênh lệch do quy đổi dư nợ danh nghĩa về sức mua hôm nay.',
  NAV: 'Net Asset Value là giá trị tài sản ròng của danh mục. Ở đây NAV gồm tiền mặt trong sổ và giá trị cổ phiếu theo giá đã nạp. Tiền ngân hàng được theo dõi riêng.',
  FIRE: 'Financial Independence, Retire Early là độc lập tài chính và nghỉ hưu sớm. Vốn mục tiêu bằng chi tiêu một năm chia cho tỷ lệ rút hằng năm.',
  'TCBS Daily':
    'Báo cáo giao dịch hằng ngày của Chứng khoán Kỹ Thương (TCBS). Đối chiếu lệnh, phí và thuế trước khi ghi sổ.',
  'XIRR / năm':
    'Tỷ suất hoàn vốn nội bộ theo ngày thực tế. Khoản nạp hoặc rút càng lớn, thời điểm giao dịch càng ảnh hưởng đến lợi suất năm của bạn.',
  'TWR cả kỳ':
    'Time-Weighted Return là lợi suất theo thời gian. Chỉ số này nối lợi suất từng giai đoạn để loại ảnh hưởng của tiền nạp và rút.',
  'TWR / năm':
    'Lợi suất TWR cả kỳ quy đổi về 365 ngày theo lãi kép. Kỳ đo càng ngắn, kết quả quy năm càng dễ biến động.',
  'Lãi/lỗ đã chốt':
    'Số tiền thu về từ các lần bán sau phí và thuế, trừ giá vốn của số cổ phiếu đã bán.',
  'Giá vốn/CP':
    'Chi phí mua bình quân của một cổ phiếu (CP) đang giữ, gồm phí mua.',
  'Lãi/lỗ mở':
    'Giá trị hiện tại của cổ phiếu đang giữ trừ giá vốn. Số này còn thay đổi trước khi bán.',
  '% NAV':
    'Tỷ trọng giá trị của mã cổ phiếu trong tổng NAV danh mục, bao gồm cả tiền mặt.',
  'Nạp ròng':
    'Tổng tiền chuyển vào tài khoản đầu tư trừ tiền rút ra trong kỳ. Khoản này được loại khi tính lãi lỗ.',
  'Điểm phần trăm':
    'Đơn vị đo chênh lệch giữa hai tỷ lệ. Nếu tiến độ FIRE tăng từ 10% lên 12% thì bạn đã tiến thêm 2 điểm phần trăm.',
  'Vốn FIRE':
    'Phần tài sản ròng dành cho mục tiêu sau khi loại các khoản không được chọn và quỹ dự phòng. Trong chế độ mô phỏng, dùng vốn bạn nhập.',
  'Góp ròng':
    'Tổng tiền dự kiến góp trừ tiền rút trong khoảng dự báo, theo sức mua hôm nay.',
  'Tăng trưởng thực':
    'Lãi lỗ trên tài sản theo sức mua hôm nay, sau khi loại vốn góp và phần thay đổi do giảm nợ.',
  'Tỷ lệ rút':
    'Tỷ lệ vốn dự kiến rút mỗi năm để chi tiêu. Với mức rút 3%, chi 120 triệu đồng mỗi năm cần 4 tỷ đồng vốn.',
  'Lợi suất danh nghĩa':
    'Lợi suất kỳ vọng mỗi năm sau phí và thuế, trước khi trừ lạm phát.',
  'Lạm phát':
    'Mức tăng giá bình quân mỗi năm. Dự báo dùng tỷ lệ này để quy đổi tiền tương lai về sức mua hôm nay.',
  'Lợi suất mô phỏng':
    'TWR quy năm đo hiệu suất danh mục sau khi loại nạp và rút. XIRR tính cả thời điểm và quy mô dòng tiền của bạn.',
}

export function Hint({ text, children, side = false }) {
  const id = useId()
  const [anchor, show] = useState(null)
  const bubble = useRef(null)
  const timer = useRef()
  const pinned = useRef(false)
  function cancel() {
    clearTimeout(timer.current)
  }
  function close() {
    cancel()
    pinned.current = false
    show(null)
  }
  function leave() {
    if (!pinned.current) {
      cancel()
      timer.current = setTimeout(close, 160)
    }
  }
  useEffect(() => cancel, [])
  useLayoutEffect(() => {
    if (!anchor) return
    const el = bubble.current
    document.dispatchEvent(new Event('financial:hint'))
    document.addEventListener('financial:hint', close)
    function position() {
      const rect = anchor.getBoundingClientRect()
      const { width, height } = el.getBoundingClientRect()
      const right = side && rect.right + width + 10 < window.innerWidth
      const left = right ? rect.right + 8 : rect.left + (rect.width - width) / 2
      const top = right
        ? rect.top + (rect.height - height) / 2
        : rect.top >= height + 16
          ? rect.top - height - 8
          : rect.bottom + 8
      el.style.left =
        Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px'
      el.style.top =
        Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px'
    }
    position()
    function scroll(e) {
      if (el.contains(e.target)) return
      if (document.activeElement === anchor && !pinned.current) position()
      else close()
    }
    function outside(e) {
      if (!anchor.contains(e.target) && !el.contains(e.target)) close()
    }
    function escape(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('financial:hint', close)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [anchor])
  return (
    <>
      {cloneElement(children, {
        'aria-describedby': anchor ? id : undefined,
        onPointerEnter: (e) => {
          if (e.pointerType === 'mouse') {
            cancel()
            show(e.currentTarget)
          }
        },
        onPointerLeave: leave,
        onFocus: (e) => {
          cancel()
          show(e.currentTarget)
        },
        onBlur: close,
        onClick: (e) => {
          if (side || pinned.current) {
            close()
            return
          }
          cancel()
          pinned.current = true
          show(e.currentTarget)
        },
      })}
      {anchor &&
        createPortal(
          <div
            ref={bubble}
            id={id}
            role="tooltip"
            className="financial-hint"
            onPointerEnter={cancel}
            onPointerLeave={leave}
          >
            {text}
          </div>,
          anchor.closest('dialog') ?? document.body,
        )}
    </>
  )
}

export function Help({ term }) {
  if (!terms[term]) return null
  return (
    <Hint text={terms[term]}>
      <button
        type="button"
        className="term-help"
        aria-label={'Giải thích ' + term}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <circle cx="10" cy="10" r="8" />
          <path strokeLinecap="round" d="M10 9v5M10 6v.3" />
        </svg>
      </button>
    </Hint>
  )
}
