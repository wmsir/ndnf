import type { ClassId } from '../types.ts';

/**
 * Honor-of-Kings-inspired painted-medallion vector skill & action emblems (64x64).
 * Strictly graphic SVG (no <text> nodes) so button textContent stays crisp for UI & QA.
 */

export const ATTACK_ICONS: Record<ClassId, string> = {
  berserker: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="atk-bsk-b" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fff4d2"/>
        <stop offset="45%" stop-color="#ff5a6e"/>
        <stop offset="100%" stop-color="#8f1024"/>
      </linearGradient>
    </defs>
    <path d="M12 46C22 24 38 14 54 10C48 26 38 40 20 50Z" fill="url(#atk-bsk-b)" stroke="#ffe8a6" stroke-width="1.8"/>
    <path d="M18 46L48 16" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" opacity="0.9"/>
    <path d="M10 42L22 54L18 58L6 46Z" fill="#d9a145" stroke="#5e370a" stroke-width="1.4"/>
    <path d="M15 20A24 24 0 0 1 46 49" fill="none" stroke="#ff7a8a" stroke-width="3" stroke-linecap="round" opacity="0.72"/>
  </svg>`,

  blademaster: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="atk-bm-b" x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stop-color="#1966a8"/>
        <stop offset="55%" stop-color="#6ce4ff"/>
        <stop offset="100%" stop-color="#ffffff"/>
      </linearGradient>
    </defs>
    <path d="M12 50L48 12L54 14L20 52Z" fill="url(#atk-bm-b)" stroke="#e6fbff" stroke-width="1.4"/>
    <path d="M52 50L16 12L10 14L44 52Z" fill="url(#atk-bm-b)" opacity="0.78" stroke="#c8f4ff" stroke-width="1.2"/>
    <circle cx="32" cy="32" r="7" fill="#ffd97a" opacity="0.35"/>
    <path d="M10 46L20 56M44 56L54 46" stroke="#f0c469" stroke-width="3.2" stroke-linecap="round"/>
  </svg>`,

  elementalist: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="atk-ele-g" cx="50%" cy="40%" r="55%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="45%" stop-color="#d591ff"/>
        <stop offset="100%" stop-color="#5a189a"/>
      </radialGradient>
    </defs>
    <path d="M14 54L40 28" stroke="#f0c469" stroke-width="4.2" stroke-linecap="round"/>
    <circle cx="44" cy="22" r="11" fill="url(#atk-ele-g)" stroke="#ffe5a3" stroke-width="1.8"/>
    <path d="M44 7L46.5 18L57 22L46.5 25.5L44 37L41.5 25.5L31 22L41.5 18Z" fill="#ffffff" opacity="0.92"/>
  </svg>`,

  warden: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="atk-wd-b" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="50%" stop-color="#8ce9ff"/>
        <stop offset="100%" stop-color="#1c648c"/>
      </linearGradient>
    </defs>
    <path d="M13 53L46 18" stroke="#e4bc72" stroke-width="4" stroke-linecap="round"/>
    <path d="M43 21L56 8L49 27Z" fill="url(#atk-wd-b)" stroke="#e4fbff" stroke-width="1.4"/>
    <path d="M35 16C45 14 52 24 44 36C41 28 38 24 31 24Z" fill="url(#atk-wd-b)" stroke="#ffffff" stroke-width="1.4"/>
  </svg>`,

  gunner: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M10 34H42L48 26H16Z" fill="#ff6a3d" stroke="#ffe5b4" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M16 34L12 49H22L26 34Z" fill="#d94524" stroke="#ffe5b4" stroke-width="1.5"/>
    <path d="M46 29L58 29M49 23L57 18M49 35L57 40" stroke="#7ceeff" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="48" cy="29" r="4" fill="#ffffff"/>
  </svg>`,

  assassin: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 48L44 10L50 18L22 50Z" fill="#c084fc" stroke="#f5e6ff" stroke-width="1.6"/>
    <path d="M52 48L20 10L14 18L42 50Z" fill="#7c3aed" stroke="#e9d5ff" stroke-width="1.5" opacity="0.88"/>
    <path d="M16 44L45 15" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    <path d="M10 46L18 54M46 54L54 46" stroke="#f0c469" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  paladin: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M14 52L40 26" stroke="#e4bc72" stroke-width="4.4" stroke-linecap="round"/>
    <rect x="30" y="10" width="24" height="16" rx="3" transform="rotate(45 42 18)" fill="#ffd15c" stroke="#fff7d6" stroke-width="1.8"/>
    <path d="M36 12L48 24" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  brawler: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M16 36C16 22 24 14 38 14C48 14 54 20 54 30C54 42 46 50 32 50H18Z" fill="#ff7838" stroke="#ffe8b8" stroke-width="1.8"/>
    <path d="M24 24V36M33 21V35M42 22V35" stroke="#7a1c0c" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M8 28H15M6 36H14M10 44H17" stroke="#ffd86b" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  archer: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M20 10C40 16 40 48 20 54" fill="none" stroke="#4ade80" stroke-width="4.2" stroke-linecap="round"/>
    <path d="M20 12L14 32L20 52" fill="none" stroke="#dcfce7" stroke-width="1.8"/>
    <path d="M14 32H54" stroke="#8ce9ff" stroke-width="3" stroke-linecap="round"/>
    <polygon points="56,32 45,26 48,32 45,38" fill="#ffffff"/>
  </svg>`,

  mecha: `<svg class="hok-emblem" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="8" y="20" width="36" height="24" rx="5" fill="#38bdf8" stroke="#e0f7ff" stroke-width="1.8"/>
    <rect x="14" y="26" width="16" height="12" rx="2" fill="#0f2942" stroke="#7dd3fc" stroke-width="1.4"/>
    <path d="M44 24H56V40H44Z" fill="#0ea5e9" stroke="#ffffff" stroke-width="1.5"/>
    <circle cx="52" cy="32" r="4" fill="#fff4c4"/>
  </svg>`,
};

export const ICON_TOUCH_DASH = `<svg class="hok-util-svg" viewBox="0 0 48 48" aria-hidden="true">
  <defs>
    <linearGradient id="dash-g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#35a7e8"/>
      <stop offset="100%" stop-color="#e3fbff"/>
    </linearGradient>
  </defs>
  <path d="M8 29L20 17L20 23L34 15L26 26L40 24L22 36L24 28Z" fill="url(#dash-g)" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M7 16H17M6 23H14" stroke="#8de8ff" stroke-width="2.2" stroke-linecap="round"/>
</svg>`;

export const ICON_TOUCH_JUMP = `<svg class="hok-util-svg" viewBox="0 0 48 48" aria-hidden="true">
  <defs>
    <linearGradient id="jmp-g" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="#22995d"/>
      <stop offset="65%" stop-color="#7ef5b4"/>
      <stop offset="100%" stop-color="#f2fff8"/>
    </linearGradient>
  </defs>
  <path d="M24 8L37 22H29V35H19V22H11Z" fill="url(#jmp-g)" stroke="#e8fff2" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M12 39C18 35 30 35 36 39" fill="none" stroke="#9effca" stroke-width="2.4" stroke-linecap="round"/>
</svg>`;

export const ICON_TOUCH_SLAM = `<svg class="hok-util-svg" viewBox="0 0 48 48" aria-hidden="true">
  <defs>
    <linearGradient id="slm-g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff4c4"/>
      <stop offset="55%" stop-color="#ff9836"/>
      <stop offset="100%" stop-color="#d62839"/>
    </linearGradient>
  </defs>
  <path d="M24 38L11 21H19V9H29V21H37Z" fill="url(#slm-g)" stroke="#fff0c2" stroke-width="1.5" stroke-linejoin="round"/>
  <ellipse cx="24" cy="39" rx="15" ry="4" fill="none" stroke="#ffd26b" stroke-width="2.2"/>
</svg>`;

export const SKILL_ICONS: Record<string, string> = {
  // ---------------- Berserker ----------------
  bsk_skill1: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M32 7L39 36H25Z" fill="#ff5468" stroke="#ffe4b5" stroke-width="1.8"/>
    <path d="M32 10V35" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M10 47L23 39L29 45L35 38L44 44L54 47" fill="none" stroke="#ff944d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <ellipse cx="32" cy="49" rx="22" ry="7" fill="rgba(255,66,94,0.38)" stroke="#ff6b81" stroke-width="2"/>
  </svg>`,

  bsk_skill2: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M14 28A19 19 0 0 1 50 22" fill="none" stroke="#ff3b56" stroke-width="6" stroke-linecap="round"/>
    <path d="M50 36A19 19 0 0 1 14 42" fill="none" stroke="#ff8266" stroke-width="6" stroke-linecap="round"/>
    <path d="M20 20L44 44M44 20L20 44" stroke="#fff0d6" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="7" fill="#700b1d" stroke="#ffd27d" stroke-width="2"/>
  </svg>`,

  bsk_skill3: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="32,6 37,22 54,16 42,30 57,38 40,40 44,56 32,44 20,56 24,40 7,38 22,30 10,16 27,22" fill="#ff3654" stroke="#ffe1b0" stroke-width="1.6"/>
    <circle cx="32" cy="32" r="9" fill="#ffffff" opacity="0.88"/>
  </svg>`,

  bsk_skill4: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 18C26 14 40 22 52 34" fill="none" stroke="#ff3b56" stroke-width="6.5" stroke-linecap="round"/>
    <path d="M12 34C24 22 38 14 52 18" fill="none" stroke="#ff8a66" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M10 46C24 38 40 38 54 46" fill="none" stroke="#ffe4b5" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M14 19C26 16 39 23 50 33" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
  </svg>`,

  bsk_awk: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="28" r="19" fill="#d91636" stroke="#ffe294" stroke-width="2.2"/>
    <circle cx="37" cy="24" r="13" fill="#2d0712"/>
    <path d="M32 6L37 46L32 58L27 46Z" fill="#fff2d2" stroke="#ff425e" stroke-width="2"/>
    <path d="M19 42H45" stroke="#ffd56b" stroke-width="3.6" stroke-linecap="round"/>
  </svg>`,

  // ---------------- Blademaster ----------------
  bm_skill1: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M18 52C36 44 20 34 38 24C44 20 42 13 34 9" fill="none" stroke="#4fd2ff" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M24 54C42 46 28 34 44 22" fill="none" stroke="#ffe58f" stroke-width="3" stroke-linecap="round"/>
    <polygon points="34,6 44,18 30,18" fill="#ffffff"/>
  </svg>`,

  bm_skill2: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M7 38C22 24 42 20 57 26C44 33 24 39 7 38Z" fill="#5ce1ff" stroke="#ffffff" stroke-width="1.6"/>
    <path d="M9 36L56 26" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
    <path d="M44 14L49 23L58 24L50 30L51 39L44 33L36 37L40 28L35 21L43 22Z" fill="#ffe58f"/>
  </svg>`,

  bm_skill3: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M9 44L27 28L23 24L45 12L36 28L41 31L18 51Z" fill="#57dcff" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M10 22H24M40 44H54" stroke="#ffe596" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  bm_skill4: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 16L52 48M52 16L12 48M32 8V56M8 32H56" stroke="#4fd2ff" stroke-width="4" stroke-linecap="round"/>
    <path d="M16 19L48 45M48 19L16 45" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="7" fill="#ffffff" opacity="0.9"/>
  </svg>`,

  bm_awk: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="20" fill="none" stroke="#ffd86b" stroke-width="2.8"/>
    <path d="M32 6L35 24L32 28L29 24Z M32 58L35 40L32 36L29 40Z M6 32L24 29L28 32L24 35Z M58 32L40 29L36 32L40 35Z" fill="#70e7ff" stroke="#ffffff" stroke-width="1.2"/>
    <circle cx="32" cy="32" r="6" fill="#ffffff"/>
  </svg>`,

  // ---------------- Elementalist ----------------
  ele_skill1: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="32,8 40,24 56,24 44,36 48,54 32,44 16,54 20,36 8,24 24,24" fill="rgba(140,233,255,0.48)" stroke="#d9fbff" stroke-width="2"/>
    <polygon points="32,14 38,32 32,50 26,32" fill="#8ce9ff" stroke="#ffffff" stroke-width="1.4"/>
    <polygon points="14,32 32,26 50,32 32,38" fill="#8ce9ff" stroke="#ffffff" stroke-width="1.4"/>
  </svg>`,

  ele_skill2: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M36 6L18 32H31L24 58L48 27H34Z" fill="#5ce1ff" stroke="#fff3be" stroke-width="2" stroke-linejoin="round"/>
    <ellipse cx="32" cy="54" rx="18" ry="5" fill="none" stroke="#8ce9ff" stroke-width="2"/>
  </svg>`,

  ele_skill3: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="13" fill="#120424" stroke="#d591ff" stroke-width="3"/>
    <ellipse cx="32" cy="32" rx="24" ry="10" transform="rotate(-24 32 32)" fill="none" stroke="#c07bff" stroke-width="3.2"/>
    <ellipse cx="32" cy="32" rx="22" ry="8" transform="rotate(28 32 32)" fill="none" stroke="#ffe094" stroke-width="2"/>
    <circle cx="32" cy="32" r="5" fill="#ffffff" opacity="0.75"/>
  </svg>`,

  ele_skill4: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <ellipse cx="14" cy="32" rx="7" ry="18" fill="none" stroke="#e4b8ff" stroke-width="2.5"/>
    <rect x="14" y="21" width="44" height="22" rx="11" fill="#b46bff" opacity="0.82"/>
    <rect x="14" y="27" width="44" height="10" rx="5" fill="#ffffff"/>
    <circle cx="14" cy="32" r="6" fill="#fff4d2"/>
  </svg>`,

  ele_awk: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M22 10L10 26M42 8L24 36M54 20L36 48" stroke="#c97dff" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="14" cy="24" r="6" fill="#ffd86b" stroke="#ffffff" stroke-width="1.6"/>
    <circle cx="26" cy="36" r="8" fill="#ffb84d" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="40" cy="46" r="7" fill="#d994ff" stroke="#ffffff" stroke-width="1.6"/>
  </svg>`,

  // ---------------- Warden ----------------
  wd_skill1: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M10 22L48 16L36 25Z M10 34L55 32L40 38Z M10 46L48 48L36 41Z" fill="#99f0ff" stroke="#ffffff" stroke-width="1.4"/>
    <ellipse cx="34" cy="32" rx="5" ry="17" fill="none" stroke="#d4f7ff" stroke-width="2"/>
  </svg>`,

  wd_skill2: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 24C18 10 46 10 52 24" fill="none" stroke="#8ce9ff" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M52 40C46 54 18 54 12 40" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
    <ellipse cx="32" cy="32" rx="22" ry="9" fill="none" stroke="#5ec8f2" stroke-width="2.6"/>
    <circle cx="32" cy="32" r="5" fill="#e6fbff"/>
  </svg>`,

  wd_skill3: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 42L46 18L56 12L46 28L12 48Z" fill="#8ce9ff" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M26 20L37 14L34 25L45 27L31 32Z" fill="#d8faff"/>
  </svg>`,

  wd_skill4: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="10,50 18,28 24,50" fill="#63ccf2" stroke="#e4fbff" stroke-width="1.4"/>
    <polygon points="22,50 32,12 42,50" fill="#9cf1ff" stroke="#ffffff" stroke-width="1.8"/>
    <polygon points="40,50 48,24 56,50" fill="#63ccf2" stroke="#e4fbff" stroke-width="1.4"/>
    <path d="M8 51H56" stroke="#d9fbff" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  wd_awk: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="21" fill="rgba(110,224,255,0.22)" stroke="#c7f6ff" stroke-width="2.4"/>
    <path d="M32 8V56M11 20L53 44M53 20L11 44" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
    <polygon points="32,18 42,32 32,46 22,32" fill="#8ce9ff" stroke="#ffffff" stroke-width="1.8"/>
  </svg>`,

  // ---------------- Gunner (赤星游侠) ----------------
  gun_twin_volley: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 22H42L52 22M8 42H42L52 42" stroke="#4fd2ff" stroke-width="4.5" stroke-linecap="round"/>
    <polygon points="58,22 44,16 48,22 44,28" fill="#ffffff"/>
    <polygon points="58,42 44,36 48,42 44,48" fill="#ffd86b"/>
    <circle cx="18" cy="22" r="5" fill="#ff6a3d" stroke="#ffffff" stroke-width="1.4"/>
    <circle cx="18" cy="42" r="5" fill="#ff6a3d" stroke="#ffffff" stroke-width="1.4"/>
  </svg>`,

  gun_grenade_arc: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M10 46Q24 14 44 26" fill="none" stroke="#ff9d47" stroke-width="2.8" stroke-dasharray="5 4" stroke-linecap="round"/>
    <polygon points="46,12 50,24 60,22 52,32 58,44 46,38 38,48 39,34 28,30 39,24" fill="#ff523b" stroke="#fff0b8" stroke-width="1.6"/>
    <circle cx="45" cy="30" r="6" fill="#ffffff"/>
  </svg>`,

  gun_slide_spray: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 44L30 36L54 16" fill="none" stroke="#4fd2ff" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M22 36L56 32M22 36L54 46" stroke="#ff7a45" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M8 52H36" stroke="#ffe596" stroke-width="3" stroke-linecap="round"/>
    <circle cx="24" cy="36" r="5" fill="#ffffff"/>
  </svg>`,

  gun_orbital_laser: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="8" y="22" width="48" height="20" rx="10" fill="#38e8ff" opacity="0.82"/>
    <rect x="8" y="28" width="48" height="8" rx="4" fill="#ffffff"/>
    <circle cx="14" cy="32" r="8" fill="#ff6a3d" stroke="#ffffff" stroke-width="2"/>
    <path d="M24 14L32 22M40 14L48 22M24 50L32 42M40 50L48 42" stroke="#ffd86b" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  gun_starfall_barrage: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="18" r="10" fill="#ff523b" stroke="#ffe8a6" stroke-width="2"/>
    <path d="M16 14L10 48M28 24L22 54M38 24L42 54M48 14L54 48" stroke="#4fd2ff" stroke-width="4" stroke-linecap="round"/>
    <path d="M8 52H56" stroke="#ffd86b" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="18" r="4" fill="#ffffff"/>
  </svg>`,

  // ---------------- Assassin (影刃织夜) ----------------
  asn_shadow_blink: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 46L34 18L28 32L56 18L30 48L36 34Z" fill="#c084fc" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M10 22H24M42 46H54" stroke="#e9d5ff" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  asn_shuriken_fan: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="32,8 37,25 54,32 37,39 32,56 27,39 10,32 27,25" fill="#b46bff" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="32" cy="32" r="6" fill="#18082b" stroke="#ffd86b" stroke-width="2"/>
    <path d="M12 14L20 22M52 14L44 22" stroke="#e9d5ff" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`,

  asn_crescent_kick: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M46 14A22 22 0 1 0 46 50A16 16 0 1 1 46 14Z" fill="#c084fc" stroke="#ffffff" stroke-width="1.8"/>
    <path d="M22 50C32 42 44 26 52 10" fill="none" stroke="#ffd86b" stroke-width="3.2" stroke-linecap="round"/>
    <polygon points="54,8 44,14 52,20" fill="#ffffff"/>
  </svg>`,

  asn_phantom_clone: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M14 48L24 14L34 48Z" fill="#7c3aed" opacity="0.65" stroke="#d8b4fe" stroke-width="1.5"/>
    <path d="M30 48L40 14L50 48Z" fill="#7c3aed" opacity="0.65" stroke="#d8b4fe" stroke-width="1.5"/>
    <path d="M22 50L32 10L42 50Z" fill="#c084fc" stroke="#ffffff" stroke-width="1.8"/>
    <path d="M10 32H54" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`,

  asn_eclipse_execute: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="20" fill="#1b0730" stroke="#c084fc" stroke-width="3"/>
    <path d="M10 14L54 50M54 14L10 50" stroke="#ff5a8a" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M12 16L52 48M52 16L12 48" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="6" fill="#ffd86b"/>
  </svg>`,

  // ---------------- Paladin (圣辉裁决) ----------------
  pal_shield_charge: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M34 10L54 18V34C54 45 45 53 34 56C23 53 14 45 14 34V18Z" fill="#ffd15c" stroke="#ffffff" stroke-width="2"/>
    <path d="M34 18V46M22 31H46" stroke="#ffffff" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M6 24H14M4 33H12M6 42H14" stroke="#ff9d3b" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  pal_dawn_hammer: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="18" y="10" width="28" height="16" rx="3" fill="#ffd15c" stroke="#ffffff" stroke-width="1.8"/>
    <path d="M32 26V48" stroke="#ff9d3b" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="32" cy="51" rx="22" ry="6" fill="rgba(255,209,92,0.4)" stroke="#ffe8a3" stroke-width="2"/>
  </svg>`,

  pal_sanctuary_nova: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="21" fill="rgba(255,209,92,0.24)" stroke="#ffd15c" stroke-width="3"/>
    <circle cx="32" cy="32" r="12" fill="none" stroke="#ffffff" stroke-width="2.4"/>
    <path d="M32 7V57M7 32H57" stroke="#fff3c4" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,

  pal_judgment_lance: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M10 50L52 10L44 28L54 30L14 54Z" fill="#ffd86b" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M16 46L48 14" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="48" cy="14" r="5" fill="#4fd2ff"/>
  </svg>`,

  pal_solar_cataclysm: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="20" y="6" width="24" height="46" rx="8" fill="#ffd15c" opacity="0.72"/>
    <rect x="26" y="6" width="12" height="46" rx="6" fill="#ffffff"/>
    <circle cx="32" cy="20" r="12" fill="#ff9436" stroke="#fff4c4" stroke-width="2"/>
    <ellipse cx="32" cy="53" rx="24" ry="6" fill="none" stroke="#ffd86b" stroke-width="2.6"/>
  </svg>`,

  // ---------------- Brawler (烈拳破军) ----------------
  brw_meteor_upper: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M22 54C20 36 28 24 38 12" fill="none" stroke="#ff523b" stroke-width="7" stroke-linecap="round"/>
    <path d="M26 52C26 38 32 26 42 14" fill="none" stroke="#ffd86b" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="40" cy="16" r="9" fill="#ff7838" stroke="#ffffff" stroke-width="1.8"/>
  </svg>`,

  brw_gatling_fists: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="44" cy="18" r="8" fill="#ff5a36" stroke="#ffe5b4" stroke-width="1.6"/>
    <circle cx="48" cy="34" r="9" fill="#ff8438" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="40" cy="48" r="8" fill="#ff5a36" stroke="#ffe5b4" stroke-width="1.6"/>
    <path d="M8 18H34M6 34H37M10 48H30" stroke="#ffd86b" stroke-width="3.4" stroke-linecap="round"/>
  </svg>`,

  brw_seismic_slam: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="24" r="12" fill="#ff6b35" stroke="#fff0c4" stroke-width="2"/>
    <path d="M8 46L20 38L28 45L36 37L45 45L56 46" fill="none" stroke="#ffd86b" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <ellipse cx="32" cy="50" rx="23" ry="6" fill="rgba(255,82,59,0.38)" stroke="#ff523b" stroke-width="2"/>
  </svg>`,

  brw_iron_counter: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="32,8 52,20 48,46 32,56 16,46 12,20" fill="#ff7838" opacity="0.35" stroke="#ffd86b" stroke-width="3"/>
    <polygon points="32,16 44,24 41,41 32,48 23,41 20,24" fill="#ff523b" stroke="#ffffff" stroke-width="2"/>
    <circle cx="32" cy="32" r="5" fill="#ffffff"/>
  </svg>`,

  brw_volcano_overdrive: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="32,6 40,22 56,18 45,32 58,44 40,44 32,58 24,44 6,44 19,32 8,18 24,22" fill="#ff3b30" stroke="#ffe596" stroke-width="1.8"/>
    <circle cx="32" cy="32" r="11" fill="#ff9436" stroke="#ffffff" stroke-width="2"/>
    <circle cx="32" cy="32" r="5" fill="#ffffff"/>
  </svg>`,

  // ---------------- Archer (翠风游隼) ----------------
  arc_triple_arrow: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M10 32L52 14M10 32H56M10 32L52 50" stroke="#4ade80" stroke-width="3.6" stroke-linecap="round"/>
    <polygon points="56,12 45,12 49,17 48,22" fill="#ffffff"/>
    <polygon points="58,32 47,27 50,32 47,37" fill="#8ce9ff"/>
    <polygon points="56,52 48,42 49,47 45,52" fill="#ffffff"/>
  </svg>`,

  arc_backflip_shot: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M44 46C22 46 14 26 24 14C30 8 40 12 42 20" fill="none" stroke="#4ade80" stroke-width="4" stroke-linecap="round"/>
    <path d="M26 24L54 44" stroke="#8ce9ff" stroke-width="3.6" stroke-linecap="round"/>
    <polygon points="56,46 45,44 50,41 51,35" fill="#ffffff"/>
  </svg>`,

  arc_pierce_snipe: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="17" fill="none" stroke="#4ade80" stroke-width="2.6"/>
    <path d="M32 9V21M32 43V55M9 32H55" stroke="#8ce9ff" stroke-width="3" stroke-linecap="round"/>
    <polygon points="58,32 44,25 48,32 44,39" fill="#ffffff"/>
    <circle cx="32" cy="32" r="4.5" fill="#ffffff"/>
  </svg>`,

  arc_gale_rain: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M18 10L12 46M30 8L24 50M42 10L36 48M54 12L48 46" stroke="#8ce9ff" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M8 52C20 46 44 46 56 52" fill="none" stroke="#4ade80" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="12" cy="46" r="2.5" fill="#ffffff"/>
    <circle cx="24" cy="50" r="2.5" fill="#ffffff"/>
    <circle cx="36" cy="48" r="2.5" fill="#ffffff"/>
  </svg>`,

  arc_tempest_barrage: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M12 22C24 10 44 10 54 22M10 36C24 26 42 26 56 36M14 50C26 42 40 42 52 50" fill="none" stroke="#4ade80" stroke-width="4" stroke-linecap="round"/>
    <path d="M16 14L48 48M48 14L16 48" stroke="#8ce9ff" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="7" fill="#ffffff"/>
  </svg>`,

  // ---------------- Mecha (机甲炮师) ----------------
  mec_plasma_burst: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="38" cy="32" r="16" fill="#38bdf8" opacity="0.82" stroke="#e0f7ff" stroke-width="2"/>
    <circle cx="38" cy="32" r="8" fill="#ffffff"/>
    <path d="M8 24H22M6 32H20M8 40H22" stroke="#ffd86b" stroke-width="3.2" stroke-linecap="round"/>
  </svg>`,

  mec_homing_missiles: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M10 48Q22 24 44 16" fill="none" stroke="#ffd86b" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M10 34Q26 30 50 32" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M10 20Q24 42 46 48" fill="none" stroke="#ff7a45" stroke-width="2.6" stroke-linecap="round"/>
    <polygon points="52,14 40,14 44,22" fill="#ffffff"/>
    <polygon points="56,32 45,27 45,37" fill="#ffffff"/>
    <polygon points="52,50 44,42 40,50" fill="#ffffff"/>
  </svg>`,

  mec_drone_deploy: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <polygon points="32,12 46,24 32,36 18,24" fill="#38bdf8" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="32" cy="24" r="5" fill="#fff4c4"/>
    <path d="M14 24L8 18M50 24L56 18M24 36L16 54M40 36L48 54" stroke="#7dd3fc" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  mec_railgun_beam: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 18H56M8 46H56" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>
    <rect x="8" y="24" width="48" height="16" rx="6" fill="#0ea5e9" opacity="0.88"/>
    <rect x="8" y="29" width="48" height="6" rx="3" fill="#ffffff"/>
    <path d="M20 18L26 24M36 18L42 24M20 46L26 40M36 46L42 40" stroke="#ffd86b" stroke-width="2.2"/>
  </svg>`,

  mec_titan_orbital: `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="22" fill="none" stroke="#ff6a3d" stroke-width="2.8" stroke-dasharray="10 6"/>
    <path d="M32 6V58M6 32H58" stroke="#38bdf8" stroke-width="2.4"/>
    <circle cx="32" cy="32" r="11" fill="#ff7838" stroke="#ffffff" stroke-width="2"/>
    <circle cx="32" cy="32" r="4.5" fill="#ffffff"/>
  </svg>`,
};

export function getSkillIconSvg(moveId: string): string {
  return (
    SKILL_ICONS[moveId] ??
    `<svg class="hok-skill-svg" viewBox="0 0 64 64" aria-hidden="true"><polygon points="32,10 52,32 32,54 12,32" fill="#ffd56b" stroke="#ffffff" stroke-width="2"/></svg>`
  );
}
