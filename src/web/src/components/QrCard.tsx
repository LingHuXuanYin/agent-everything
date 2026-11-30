import { useState } from 'react';

/**
 * 二维码卡片。
 * 图片缺失或加载失败时显示占位框，避免出现破图。
 */
export function QrCard({
  title,
  src,
  caption,
}: {
  title: string;
  src: string;
  caption: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="qr-card">
      <div className="qr-frame">
        {failed ? (
          <span className="qr-missing">二维码待补充</span>
        ) : (
          <img
            src={src}
            alt={`${title}二维码`}
            width={220}
            height={220}
            loading="lazy"
            onError={() => setFailed(true)}
          />
        )}
      </div>
      <b>{title}</b>
      <p>{caption}</p>
    </div>
  );
}
