import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui';
import { avatarSize, compressPortrait } from '../../utils/avatarCodec';

export function AvatarUploader({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream>();
  const [error, setError] = useState('');
  const size = avatarSize(value);
  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);
  const capture = (source: CanvasImageSource, w: number, h: number) => {
    try {
      onChange(compressPortrait(source, w, h));
      setStream(undefined);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <div className="p-4 rounded-xl border border-line space-y-3">
      <div className="flex gap-4 items-center">
        {value && <img className="rounded-lg w-20 h-20" src={value} alt="Ảnh xem trước" />}
        <div className="flex-1 min-w-0">
          <label className="field-label">
            Chân dung · JPEG 112 × 112
            <input
              type="file"
              accept="image/*"
              className="block w-full mt-2 text-xs"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const image = await createImageBitmap(file);
                  capture(image, image.width, image.height);
                  image.close();
                } catch {
                  setError('Không đọc được tệp ảnh.');
                }
              }}
            />
          </label>
          <progress className="w-full h-2 accent-blue-600" value={size} max={6144} />
          <p className="text-xs text-stone-500">
            {(size / 1024).toFixed(2)} / 6 KB · {Math.ceil(size / 192)} gói APDU
          </p>
        </div>
      </div>
      {stream ? (
        <div className="space-y-2">
          <video
            ref={video}
            muted
            autoPlay
            playsInline
            className="w-40 aspect-square object-cover rounded-lg"
          />
          <Button
            type="button"
            onClick={() => {
              const v = video.current!;
              capture(v, v.videoWidth, v.videoHeight);
            }}
          >
            Chụp ảnh
          </Button>
          <Button type="button" onClick={() => setStream(undefined)}>
            Tắt camera
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          onClick={async () => {
            try {
              setStream(await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }));
            } catch {
              setError('Không mở được camera. Hãy kiểm tra quyền truy cập hoặc chọn tệp.');
            }
          }}
        >
          Mở camera
        </Button>
      )}
      {value && (
        <Button type="button" size="sm" onClick={() => onChange('')}>
          Bỏ ảnh đã chọn
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
