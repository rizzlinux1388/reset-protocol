import { SPECIMENS } from './specimens'
import type { SpecimenForm } from './specimens'

export function SpecimenArtwork({ form, active }: { form: SpecimenForm; active: boolean }) {
  const color = SPECIMENS.find((specimen) => specimen.id === form)?.color ?? SPECIMENS[0].color

  return (
    <>
      <span
        aria-hidden="true"
        className={`specimen-art specimen-art-photo${active ? ' is-active' : ' is-dormant'}`}
        data-specimen={form}
        data-state-label={active ? 'Active' : 'Dormant'}
        role="presentation"
      />
      <svg
        aria-hidden="true"
        className="specimen-art specimen-art-svg"
        data-specimen={form}
        focusable="false"
        role="presentation"
        viewBox="40 10 160 150"
      >
        <ellipse cx="120" cy="158" rx="57" ry="7" fill="#302e29" fillOpacity=".2" />
        <path
          d="M92 27h56v12c0 8 13 14 22 22 9 9 13 19 13 32v33c0 14-9 23-22 29v8H79v-8c-13-6-22-15-22-29V93c0-13 4-23 13-32 9-8 22-14 22-22z"
          fill="#dce7dc"
          fillOpacity=".5"
          stroke="#806039"
          strokeWidth="2"
        />
        <path d="M69 91h102v35c0 10-5 18-14 24H83c-9-6-14-14-14-24z" fill="#b9c9b6" fillOpacity=".18" />
        <path d="M52 31q0-6 8-6h120q8 0 8 6v8H52z" fill="#b38a45" stroke="#624823" strokeWidth="1.4" />
        <path d="M52 145q0-4 6-4h124q6 0 6 4v8H52z" fill="#b38a45" stroke="#624823" strokeWidth="1.4" />
        <path d="M59 27h122v3H59zM58 148h124v2H58z" fill="#e5c779" stroke="#624823" strokeWidth="1" />
        <circle cx="62" cy="34" r="2" fill="#e5c779" />
        <circle cx="178" cy="34" r="2" fill="#e5c779" />
        <circle cx="62" cy="148" r="2" fill="#e5c779" />
        <circle cx="178" cy="148" r="2" fill="#e5c779" />

        <SpecimenBody color={color} form={form} />

        {active ? (
          <g>
            <g className="specimen-eyes">
              <ellipse cx="108" cy="96" rx="7" ry="9" fill="#f3ead4" stroke="#493c2b" strokeWidth="2" />
              <ellipse cx="131" cy="96" rx="7" ry="9" fill="#f3ead4" stroke="#493c2b" strokeWidth="2" />
              <circle cx="110" cy="96" r="2.8" fill="#302e29" />
              <circle cx="133" cy="96" r="2.8" fill="#302e29" />
            </g>
            <path d="M108 112q11 10 23 0" fill="none" stroke="#493c2b" strokeLinecap="round" strokeWidth="2.8" />
          </g>
        ) : (
          <g fill="none" stroke="#493c2b" strokeLinecap="round" strokeWidth="2.8">
            <path d="M101 98q7 5 14 0M124 98q7 5 14 0M110 113q9 5 18 0" />
          </g>
        )}

        <path d="M67 70q9-8 11 8v48q0 12 8 18" fill="none" stroke="#fffbe5" strokeLinecap="round" strokeWidth="3" opacity=".8" />
        <path d="M173 76v48q0 10-6 17M105 44h30" fill="none" stroke="#fffbe5" strokeLinecap="round" strokeWidth="1.6" opacity=".72" />
        <path d="M56 40h128M56 140h128" fill="none" stroke="#624823" strokeWidth="1.2" />
      </svg>
    </>
  )
}

function SpecimenBody({ form, color }: { form: SpecimenForm; color: string }) {
  const outline = '#59452d'

  switch (form) {
    case 'round':
      return (
        <g>
          <path
            d="M100 78 88 61M92 94 69 91M99 111 80 128M119 73 119 51M139 82 155 65M148 99 170 96M140 118 158 135M119 126v15"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth="10"
          />
          <circle cx="86" cy="58" r="6" fill={color} />
          <circle cx="66" cy="90" r="6" fill={color} />
          <circle cx="77" cy="131" r="6" fill={color} />
          <circle cx="119" cy="47" r="6" fill={color} />
          <circle cx="159" cy="62" r="6" fill={color} />
          <circle cx="174" cy="95" r="6" fill={color} />
          <circle cx="162" cy="138" r="6" fill={color} />
          <circle cx="119" cy="144" r="6" fill={color} />
          <circle cx="119" cy="99" r="31" fill={color} stroke={outline} strokeWidth="3" />
        </g>
      )
    case 'flowing':
      return (
        <g>
          <path
            d="M101 82C78 68 68 58 74 48c4-7 13-6 14 1M91 100C66 99 56 105 59 115c2 8 11 8 14 3M100 117C82 132 80 145 91 148c8 2 12-5 10-10M137 79c22-15 27-27 19-34-6-5-13-1-12 5M149 98c25-5 37 1 35 11-2 8-10 9-15 3M139 119c17 18 16 31 5 33-8 1-12-5-9-11"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="10"
          />
          <path d="M100 76q18-17 38-3 15 12 10 33-5 22-25 27-22 4-34-13-12-17-2-34 4-7 13-10z" fill={color} stroke={outline} strokeLinejoin="round" strokeWidth="3" />
        </g>
      )
    case 'curled':
      return (
        <g>
          <path
            d="M99 88C80 77 77 65 84 59c7-6 15 1 11 7-2 3-6 3-7 0M141 86c17-17 31-18 35-9 4 8-4 14-10 9-3-2-2-6 1-7M98 112c-21 7-28 18-21 25 6 7 15 2 11-4M142 112c17 8 23 19 16 25-6 6-14 1-10-5"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="11"
          />
          <path d="M100 77q11-10 21-4 12-9 23 1 18 2 18 18 10 12-1 24-2 18-18 18-11 11-23 3-17 4-24-11-15-9-9-24-5-15 13-25z" fill={color} stroke={outline} strokeLinejoin="round" strokeWidth="3" />
        </g>
      )
    case 'lobed':
      return (
        <g>
          <path d="M116 66q10-11 18 1 17-3 19 13 15 5 8 19 11 13-2 22 3 16-13 18-8 14-21 5-12 10-21-3-16 5-19-11-15-8-4-20-10-13 3-22-3-14 11-18 6-15 21-4z" fill={color} stroke={outline} strokeLinejoin="round" strokeWidth="3" />
          <path d="M104 79q-18-13-26-3M99 96q-22-5-29 5M101 115q-18 10-17 20M140 75q13-16 23-10M151 96q20-8 27 2M147 117q17 7 20 18" fill="none" stroke={color} strokeLinecap="round" strokeWidth="8" />
          <circle cx="76" cy="76" r="4" fill={color} />
          <circle cx="67" cy="101" r="4" fill={color} />
          <circle cx="84" cy="137" r="4" fill={color} />
          <circle cx="165" cy="64" r="4" fill={color} />
          <circle cx="179" cy="98" r="4" fill={color} />
          <circle cx="169" cy="137" r="4" fill={color} />
        </g>
      )
    case 'asymmetrical':
      return (
        <g>
          <path
            d="M101 83C81 76 72 63 78 55c6-7 14-3 12 3M96 105C75 104 67 114 73 122c5 7 12 4 11-1M106 119c-10 16-8 27 1 28 8 1 11-6 7-11M139 79c12-19 25-23 31-15 5 7 0 13-6 12M150 97c24-9 38-3 36 7-2 9-12 11-17 4M143 117c12 13 12 24 3 27-7 2-12-4-9-10"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="10"
          />
          <path d="M112 73q12-8 21 3 18-4 22 13 10 9 2 21 4 15-9 20-11 16-24 5-15 7-20-7-17-3-12-19-12-14 3-23 2-13 17-13z" fill={color} stroke={outline} strokeLinejoin="round" strokeWidth="3" />
        </g>
      )
  }
}
