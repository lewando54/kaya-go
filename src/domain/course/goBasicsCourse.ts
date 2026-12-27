import type { Coord, SupportedBoardSize } from '@/domain/go-engine/types';
import type { SupportedLocale } from '@/i18n';

export interface LocalizedText {
  pl: string;
  en: string;
}

export interface CourseStep {
  id: string;
  boardSize: SupportedBoardSize;
  initialState: {
    black?: string;
    white?: string;
  };
  prompt: LocalizedText;
  explanation: LocalizedText;
  /** Any of these coordinates completes the interactive step */
  acceptedMoves: Coord[];
  /** Optional visual hint rings shown on the board */
  highlightCoords?: Coord[];
}

export interface CourseLesson {
  id: string;
  order: number;
  title: LocalizedText;
  summary: LocalizedText;
  steps: CourseStep[];
}

export function pickLocalized(text: LocalizedText, locale: SupportedLocale): string {
  return locale === 'pl' ? text.pl : text.en;
}

/**
 * 6-lesson interactive Go / Baduk fundamentals course working 100% offline without login.
 * Coordinates use OGS SGF pairs ('aa' = (0,0), 'cc' = (2,2), etc.).
 */
export const GO_BASICS_COURSE: ReadonlyArray<CourseLesson> = [
  {
    id: 'lesson-1-liberties',
    order: 1,
    title: {
      pl: '1. Plansza, kamienie i oddechy',
      en: '1. Board, Stones & Liberties',
    },
    summary: {
      pl: 'Poznaj przecięcia, oddechy (liberties) oraz sposób łączenia kamieni w grupy.',
      en: 'Learn intersections, liberties, and how adjacent stones form connected groups.',
    },
    steps: [
      {
        id: 'l1-s1',
        boardSize: 5,
        initialState: { black: 'cc' },
        prompt: {
          pl: 'Kamienie stawiamy na przecięciach linii. Postaw czarny kamień obok środka (na jednym z zaznaczonych oddechów), aby połączyć go w grupę.',
          en: 'Stones are placed on line intersections. Place a black stone next to the center (on a highlighted liberty) to connect them into a group.',
        },
        explanation: {
          pl: 'Dwa połączone ortogonalnie kamienie dzielą wspólne oddechy (tu 6 oddechów zamiast 4).',
          en: 'Orthogonally connected stones share liberties (6 liberties here instead of 4).',
        },
        acceptedMoves: [
          { x: 2, y: 1 },
          { x: 2, y: 3 },
          { x: 1, y: 2 },
          { x: 3, y: 2 },
        ],
        highlightCoords: [
          { x: 2, y: 1 },
          { x: 2, y: 3 },
          { x: 1, y: 2 },
          { x: 3, y: 2 },
        ],
      },
    ],
  },
  {
    id: 'lesson-2-atari',
    order: 2,
    title: {
      pl: '2. Atari i bicie kamieni',
      en: '2. Atari & Capturing',
    },
    summary: {
      pl: 'Gdy grupa ma tylko jeden oddech, znajduje się w Atari. Zamknij go, aby zbić kamień.',
      en: 'When a group has only one liberty left, it is in Atari. Fill it to capture.',
    },
    steps: [
      {
        id: 'l2-s1',
        boardSize: 5,
        initialState: {
          white: 'cc',
          black: 'cbcdbc', // (2,1), (2,3), (1,2) -> White at (2,2) has 1 liberty at (3,2)
        },
        prompt: {
          pl: 'Biały kamień na środku jest w Atari — ma już tylko jeden oddech. Zbij go!',
          en: 'The white stone in the center is in Atari — only one liberty remains. Capture it!',
        },
        explanation: {
          pl: 'Świetnie! Biały kamień stracił ostatni oddech i został zdjęty z planszy jako jeniec.',
          en: 'Great! The white stone lost its last liberty and was captured as a prisoner.',
        },
        acceptedMoves: [{ x: 3, y: 2 }],
        highlightCoords: [{ x: 3, y: 2 }],
      },
      {
        id: 'l2-s2',
        boardSize: 5,
        initialState: {
          white: 'aa',
          black: 'ba', // (1,0) -> White corner stone at (0,0) has 1 liberty at (0,1)
        },
        prompt: {
          pl: 'W rogu planszy kamień ma od początku tylko 2 oddechy. Zbij biały kamień w narożniku!',
          en: 'A stone in the corner starts with only 2 liberties. Capture the corner stone!',
        },
        explanation: {
          pl: 'Rogi i bandy wymagają mniej kamieni do otoczenia, dlatego w Go gra zaczyna się w rogach.',
          en: 'Corners and edges take fewer stones to surround, which is why Go openings start in corners.',
        },
        acceptedMoves: [{ x: 0, y: 1 }],
      },
    ],
  },
  {
    id: 'lesson-3-ko',
    order: 3,
    title: {
      pl: '3. Zakaz samobójstwa i zasada Ko',
      en: '3. No Suicide & The Ko Rule',
    },
    summary: {
      pl: 'Dlaczego nie można zagrać w punkt bez oddechów (chyba że bijesz) i jak działa Ko.',
      en: 'Why you cannot self-capture (unless capturing enemy stones) and how Ko prevents infinite loops.',
    },
    steps: [
      {
        id: 'l3-s1',
        boardSize: 5,
        initialState: {
          white: 'baab', // White at (1,0) and (0,1) surrounding corner (0,0)
          black: 'cabb', // Black at (2,0) and (1,1) putting White(1,0) in Atari at (0,0)
        },
        prompt: {
          pl: 'Zbij biały kamień na (1,0) grając w punkt, który wygląda jak zamknięty — ale bicie otwiera oddechy!',
          en: 'Capture the white stone by playing into the surrounded point — capturing is NOT suicide!',
        },
        explanation: {
          pl: 'Ruch bez własnych oddechów jest legalny, jeśli natychmiast zbija kamienie przeciwnika. Jeśli powstaje symetryczne Ko, przeciwnik nie może odbić w następnym ruchu.',
          en: 'Playing into zero liberties is legal whenever it immediately captures enemy stones. Under Ko, your opponent cannot recapture on the very next turn.',
        },
        acceptedMoves: [{ x: 0, y: 0 }],
      },
    ],
  },
  {
    id: 'lesson-4-two-eyes',
    order: 4,
    title: {
      pl: '4. Życie i śmierć — dwa prawdziwe oczy',
      en: '4. Life & Death — Two True Eyes',
    },
    summary: {
      pl: 'Grupa z dwoma osobnymi oczami jest nieśmiertelna — przeciwnik nigdy nie zdoła jej zbić.',
      en: 'A group with two separate eyes is unconditionally alive and can never be captured.',
    },
    steps: [
      {
        id: 'l4-s1',
        boardSize: 7,
        initialState: {
          // Black wall along top-left corner with internal space (0,0), (1,0), (2,0)
          black: 'daabbbcbdb',
          white: 'eaebecdc',
        },
        prompt: {
          pl: 'Czarna grupa ma 3 wolne punkty w rzędzie u góry (A7–C7). Zagraj w środek, aby podzielić przestrzeń na dwa prawdziwe oczy!',
          en: 'Black has 3 empty points in a row at the top (A7–C7). Play the center point to split it into two true eyes!',
        },
        explanation: {
          pl: 'Biały nie może zagrać jednocześnie w oba oczy, bo każde z osobna byłoby nielegalnym samobójstwem. Grupa żyje na stałe!',
          en: 'White cannot fill both eyes simultaneously since either single move is illegal suicide. Black is unconditionally alive!',
        },
        acceptedMoves: [{ x: 1, y: 0 }],
      },
    ],
  },
  {
    id: 'lesson-5-scoring',
    order: 5,
    title: {
      pl: '5. Terytorium, Komi i koniec partii',
      en: '5. Territory, Komi & Scoring',
    },
    summary: {
      pl: 'Domknij granicę terytorium, poznaj rekompensatę Komi (6.5 / 7.5) i fazę liczenia punktów.',
      en: 'Seal your territory boundary, learn Komi compensation (6.5 / 7.5), and end-of-game scoring.',
    },
    steps: [
      {
        id: 'l5-s1',
        boardSize: 5,
        initialState: {
          black: 'cabaccce', // Vertical border at x=2 missing (2,3)='cd'
          white: 'dadbdcddde',
        },
        prompt: {
          pl: 'Granica czarnego terytorium po lewej ma jedną dziurę. Domknij ją, zanim obaj gracze spasują!',
          en: 'Black’s territory border on the left has one gap. Seal it before both players pass!',
        },
        explanation: {
          pl: 'Gdy granice są szczelne, obaj gracze pasują i oznaczają martwe kamienie. Białe dostają Komi za grę jako drugi gracz.',
          en: 'Once all borders are sealed, both players pass and mark dead stones. White receives Komi to compensate for moving second.',
        },
        acceptedMoves: [{ x: 2, y: 3 }],
      },
    ],
  },
  {
    id: 'lesson-6-tactics',
    order: 6,
    title: {
      pl: '6. Pierwsze kształty: Drabinka i Sieć',
      en: '6. First Tactics: Ladder & Net',
    },
    summary: {
      pl: 'Złap uciekający kamień przeciwnika, zabierając mu drogę ucieczki w stronę środka.',
      en: 'Trap an escaping enemy stone by cutting off its path toward the center.',
    },
    steps: [
      {
        id: 'l6-s1',
        boardSize: 7,
        initialState: {
          white: 'cc',
          black: 'bccb',
        },
        prompt: {
          pl: 'Biały kamień stoi między dwoma czarnymi. Zamiast gonić go w pustą przestrzeń, zagraj Atari z góry lub z boku, kierując go w stronę krawędzi (lub złap w sieć na przekątnej D4)!',
          en: 'White is between two black stones. Trap White cleanly in a net (Geta) at the diagonal point (3,3) or force an Atari toward the edge!',
        },
        explanation: {
          pl: 'Sieć (Geta) oraz Drabinka (Shicho) to podstawowe motywy taktyczne, które będziesz ćwiczyć w zakładce Tsumego.',
          en: 'Nets (Geta) and Ladders (Shicho) are foundational Go tactics you will practice further in Tsumego.',
        },
        acceptedMoves: [
          { x: 3, y: 3 },
          { x: 3, y: 2 },
          { x: 2, y: 3 },
        ],
      },
    ],
  },
];
