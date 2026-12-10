"use client";

import { motion } from "framer-motion";

/** Original cartoon Cal-style bear in a blue-and-gold sweater and cap. */
export default function BearMascot({ size = 140, className = "" }: { size?: number; className?: string }) {
  const brown = "#8B5A2B";
  const tan = "#E8C39E";
  const ink = "#18181B";
  return (
    <motion.svg
      viewBox="0 0 200 220"
      width={size}
      height={size * 1.1}
      className={className}
      role="img"
      aria-label="Cartoon Cal bear waving"
      initial={{ y: 0 }}
      animate={{ y: [0, -4, 0] }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
    >
      {/* body + sweater */}
      <ellipse cx="100" cy="175" rx="58" ry="42" fill="var(--blue, #003262)" stroke={ink} strokeWidth="4" />
      <path d="M62 150 Q100 170 138 150" fill="none" stroke="var(--gold, #FDB515)" strokeWidth="7" strokeLinecap="round" />
      <text x="100" y="198" textAnchor="middle" fontSize="30" fontWeight="900" fill="var(--gold, #FDB515)" fontFamily="Georgia, serif">
        C
      </text>
      {/* left arm resting */}
      <ellipse cx="50" cy="178" rx="14" ry="22" fill={brown} stroke={ink} strokeWidth="4" transform="rotate(20 50 178)" />
      {/* right arm waving */}
      <motion.g
        style={{ transformOrigin: "140px 160px" }}
        animate={{ rotate: [0, -18, 0, -18, 0] }}
        transition={{ duration: 1.6, repeat: Infinity, repeatDelay: 1.2 }}
      >
        <ellipse cx="160" cy="130" rx="14" ry="24" fill={brown} stroke={ink} strokeWidth="4" transform="rotate(-30 160 130)" />
      </motion.g>
      {/* ears */}
      <circle cx="58" cy="52" r="20" fill={brown} stroke={ink} strokeWidth="4" />
      <circle cx="58" cy="52" r="9" fill={tan} />
      <circle cx="142" cy="52" r="20" fill={brown} stroke={ink} strokeWidth="4" />
      <circle cx="142" cy="52" r="9" fill={tan} />
      {/* head */}
      <circle cx="100" cy="92" r="52" fill={brown} stroke={ink} strokeWidth="4" />
      {/* cap */}
      <path d="M52 78 Q100 20 148 78 Z" fill="var(--blue, #003262)" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <path d="M140 74 Q168 72 174 84 Q150 86 140 80 Z" fill="var(--blue, #003262)" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <circle cx="100" cy="40" r="6" fill="var(--gold, #FDB515)" stroke={ink} strokeWidth="3" />
      {/* face */}
      <ellipse cx="100" cy="112" rx="26" ry="20" fill={tan} />
      <circle cx="82" cy="96" r="5.5" fill={ink} />
      <circle cx="118" cy="96" r="5.5" fill={ink} />
      <circle cx="84" cy="94" r="1.8" fill="#fff" />
      <circle cx="120" cy="94" r="1.8" fill="#fff" />
      <ellipse cx="100" cy="106" rx="8" ry="5.5" fill={ink} />
      <path d="M90 116 Q100 126 110 116" fill="none" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
      <ellipse cx="70" cy="114" rx="7" ry="4" fill="#F4A6A6" opacity="0.8" />
      <ellipse cx="130" cy="114" rx="7" ry="4" fill="#F4A6A6" opacity="0.8" />
    </motion.svg>
  );
}
