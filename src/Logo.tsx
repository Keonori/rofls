export default function Logo() {
  return (
    <svg
      className="logo"
      role="img"
      aria-label="Polska Royale"
      viewBox="0 0 480 340"
    >
      <defs>
        <linearGradient id="gold" x2="0" y2="1">
          <stop stopColor="#fff392" />
          <stop offset=".48" stopColor="#ffdc22" />
          <stop offset=".51" stopColor="#ffc114" />
          <stop offset="1" stopColor="#ff9400" />
        </linearGradient>
        <linearGradient id="ice" x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".55" stopColor="#fff" />
          <stop offset=".56" stopColor="#e9faff" />
          <stop offset="1" stopColor="#a5d9ff" />
        </linearGradient>
      </defs>
      <g
        transform="rotate(-5 240 170) skewX(-5)"
        stroke="#100f2a"
        strokeWidth="8"
        strokeLinejoin="round"
      >
        <path
          fill="#f53154"
          d="M66 181L16 146 27 182 8 179 69 238M450 181L494 146 483 182 499 179 437 238"
        />
        <g transform="translate(250 12)">
          <path
            d="M-50 67L-69 11 -29 34 0 -3 29 34 69 11 50 67Z"
            fill="url(#gold)"
          />
          <path
            d="M-48 54L-56 29 -28 46 0 11 28 46 56 29 48 54"
            fill="none"
            stroke="#fff499"
            strokeWidth="4"
          />
          <path d="M-10 45L0 32 10 45 0 58Z" strokeWidth="4" fill="#fd2a48" />
        </g>
        {['POLSKA', 'ROYALE'].map((word, i) => (
          <g key={word} transform={'translate(256 ' + (i ? 297 : 178) + ')'}>
            {[15, 8, 0].map((dy, j) => (
              <text
                key={j}
                y={dy}
                textAnchor="middle"
                textLength={i ? 399 : 365}
                lengthAdjust="spacingAndGlyphs"
                fontFamily="Anton"
                fontSize="126"
                strokeWidth={j === 0 ? 23 : j === 1 ? 10 : 4}
                fill={
                  j === 2
                    ? i
                      ? 'url(#gold)'
                      : 'url(#ice)'
                    : j === 1
                      ? i
                        ? '#dd4315'
                        : '#638ac8'
                      : '#100f2a'
                }
              >
                {word}
              </text>
            ))}
          </g>
        ))}
      </g>
    </svg>
  )
}
