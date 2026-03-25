import Image from "next/image";

interface LogoProps {
  width?: number;
  height?: number;
  alt?: string;
  className?: string;
}

export default function Logo({
  width = 125,
  height = 34,
  alt = "OpticSmile Logo",
  className = "",
}: LogoProps) {
  return (
    <div className={`relative ${className}`} style={{ width, height }}>
      <Image
        src="/9bbcc4ee0cb86d74139b9f2e331576cbaa1de5e2.png"
        alt={alt}
        fill
        className="object-cover"
        priority
      />
    </div>
  );
}
