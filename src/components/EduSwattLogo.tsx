interface EduSwattLogoProps {
  className?: string;
  size?: number;
}

/**
 * Original EduSwatt Studio emblem:
 * An open knowledge book combined with a multimedia play symbol and rising digital pixels.
 */
export function EduSwattLogo({ className = '', size = 56 }: EduSwattLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Logo EduSwatt Studio"
    >
      {/* Left & Right Open Book Pages */}
      <path
        d="M8 18C8 15.8 9.8 14 12 14H28C30.2 14 32 15.8 32 18V48C27 45.2 17 45.2 8 48V18Z"
        fill="#0E7AFE"
        fillOpacity="0.92"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M56 18C56 15.8 54.2 14 52 14H36C33.8 14 32 15.8 32 18V48C37 45.2 47 45.2 56 48V18Z"
        fill="#0284C7"
        fillOpacity="0.9"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Golden Knowledge Base Curve */}
      <path
        d="M12 52C21 48.5 43 48.5 52 52"
        stroke="#F59E0B"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Center Play Triangle */}
      <path
        d="M27 23L41 31L27 39V23Z"
        fill="#FFFFFF"
        stroke="#0B2559"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Rising Digital Pixels */}
      <rect x="44" y="6" width="5" height="5" rx="1" fill="#FBBF24" />
      <rect x="51" y="10" width="4" height="4" rx="1" fill="#F59E0B" />
      <rect x="38" y="9" width="3.5" height="3.5" rx="0.8" fill="#38BDF8" />
    </svg>
  );
}
