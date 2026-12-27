import type {
  BoardAnnotation,
  BoardConnection,
  Coord,
  SupportedBoardSize,
} from '@/domain/go-engine/types';
import type { DynamicOverlayOptions } from '@/domain/course/boardOverlays';
import type { SupportedLocale } from '@/i18n';

export interface LocalizedText {
  pl: string;
  en: string;
}

export type CourseStepKind = 'intro' | 'interactive';

export interface CourseStep {
  id: string;
  kind: CourseStepKind;
  title: LocalizedText;
  /** Clear conceptual explanation introducing any Go term before asking the user to act */
  concept: LocalizedText;
  boardSize: SupportedBoardSize;
  initialState: {
    black?: string;
    white?: string;
  };
  /** Action prompt for interactive steps (or summary takeaway for intro steps) */
  prompt: LocalizedText;
  /** Detailed feedback shown once the interactive step is solved */
  explanation: LocalizedText;
  /** Optional contextual nudge when the learner taps an incorrect intersection */
  wrongHint?: LocalizedText;
  /** Any of these coordinates completes an interactive step (empty for 'intro' steps) */
  acceptedMoves: Coord[];
  /** Optional visual hint rings (kept for backwards compatibility) */
  highlightCoords?: Coord[];
  /** Explicit static board annotations shown BEFORE the move */
  annotations?: BoardAnnotation[];
  /** Explicit static chain/cut connections shown BEFORE the move */
  connections?: BoardConnection[];
  /** Dynamic liberty/Atari/chain markers computed live BEFORE the move */
  dynamicOverlays?: DynamicOverlayOptions;
  /** Explicit static board annotations shown AFTER the move is solved */
  solvedAnnotations?: BoardAnnotation[];
  /** Explicit static connections shown AFTER the move is solved */
  solvedConnections?: BoardConnection[];
  /** Dynamic liberty/Atari/chain markers computed live AFTER the move */
  solvedDynamicOverlays?: DynamicOverlayOptions;
}

export interface CourseLesson {
  id: string;
  order: number;
  title: LocalizedText;
  summary: LocalizedText;
  steps: CourseStep[];
}

export function pickLocalized(
  text: LocalizedText,
  locale: SupportedLocale,
): string {
  return locale === 'pl' ? text.pl : text.en;
}

const FIVE_BY_FIVE_TERRITORY_ANNOTATIONS: BoardAnnotation[] = [
  // Black territory: columns A (0) and B (1), rows 0..4 (10 points)
  ...[0, 1, 2, 3, 4].flatMap((y) => [
    { x: 0, y, kind: 'territory_black' as const },
    { x: 1, y, kind: 'territory_black' as const },
  ]),
  // White territory: column E (4), rows 0..4 (5 points)
  ...[0, 1, 2, 3, 4].map((y) => ({
    x: 4,
    y,
    kind: 'territory_white' as const,
  })),
];

/**
 * 6-lesson, 21-step interactive Go / Baduk fundamentals course working 100% offline.
 * Coordinates use OGS SGF pairs ('aa' = (0,0) top-left, 'cc' = (2,2), etc.).
 */
export const GO_BASICS_COURSE: ReadonlyArray<CourseLesson> = [
  {
    id: 'lesson-1-liberties',
    order: 1,
    title: {
      pl: '1. Czym jest Go: oddechy, łańcuchy i cięcie',
      en: '1. Intro to Go: Liberties, Chains & Cutting',
    },
    summary: {
      pl: 'Historia gry, cel partii, oddechy, łańcuchy kamieni oraz przecinanie po przekątnej.',
      en: 'Origins, goal of the game, liberties, stone chains, and cutting diagonals.',
    },
    steps: [
      {
        id: 'l1-s1',
        kind: 'intro',
        title: {
          pl: 'Czym jest Go i skąd się wzięło?',
          en: 'What Is Go and Where Did It Come From?',
        },
        concept: {
          pl: 'Go (w Chinach Weiqi, w Korei Baduk) powstało ponad 4000 lat temu i jest najstarszą nieprzerwanie rozgrywaną grą planszową na świecie.\n\nDwóch graczy na przemian kładzie czarne i białe kamienie na przecięciach linii (nie wewnątrz kwadratów). Zawsze zaczynają Czarne, a raz położony kamień nigdy się nie przesuwa — można go jedynie zbić, całkowicie go otaczając.',
          en: 'Go (Weiqi in China, Baduk in Korea) originated over 4,000 years ago and is the oldest board game still played continuously today.\n\nTwo players take turns placing black and white stones on line intersections (not inside squares). Black always moves first, and once placed, stones never move — they can only be captured by being completely surrounded.',
        },
        boardSize: 5,
        initialState: {
          black: 'cabacccdce',
          white: 'dadbdcddde',
        },
        annotations: FIVE_BY_FIVE_TERRITORY_ANNOTATIONS,
        prompt: {
          pl: 'Cel gry: otoczyć swoimi kamieniami więcej wolnych przecięć (terytorium) niż przeciwnik. Na planszy powyżej Czarne kontrolują lewą stronę (10 pkt), a Białe prawą (5 pkt).',
          en: 'Goal of the game: surround more empty intersections (territory) than your opponent. Above, Black controls the left side (10 pts) and White controls the right (5 pts).',
        },
        explanation: {
          pl: 'Gotowe — przejdźmy do pierwszej zasady na planszy: oddechów!',
          en: 'Ready — let’s learn the first rule on the board: liberties!',
        },
        acceptedMoves: [],
      },
      {
        id: 'l1-s2',
        kind: 'interactive',
        title: {
          pl: 'Oddechy kamienia (Liberties)',
          en: 'Liberties of a Stone',
        },
        concept: {
          pl: 'Każdy kamień na planszy potrzebuje „oddechów” (ang. liberties), aby przeżyć. Oddech to każde wolne przecięcie połączone bezpośrednio linią z kamieniem: góra, dół, lewo lub prawo — nigdy po przekątnej!\n\nKamień na środku ma 4 oddechy, przy krawędzi (bandzie) tylko 3, a w narożniku zaledwie 2.',
          en: 'Every stone on the board needs “liberties” (breathing spaces) to survive. A liberty is any empty intersection directly connected by a grid line: up, down, left, or right — never diagonally!\n\nA stone in the center starts with 4 liberties, on the edge only 3, and in the corner just 2.',
        },
        boardSize: 5,
        initialState: { white: 'cc' },
        dynamicOverlays: { showLiberties: 'white' },
        annotations: [
          { x: 2, y: 1, kind: 'target' },
          { x: 2, y: 3, kind: 'target' },
          { x: 1, y: 2, kind: 'target' },
          { x: 3, y: 2, kind: 'target' },
        ],
        prompt: {
          pl: 'Zielone kropki pokazują 4 oddechy białego kamienia. Postaw czarny kamień na jednym z zaznaczonych przecięć, aby zabrać mu pierwszy oddech.',
          en: 'The green dots mark the white stone’s 4 liberties. Place a black stone on any highlighted intersection to take away one liberty.',
        },
        wrongHint: {
          pl: 'Upewnij się, że dotykasz jednego z 4 zielonych punktów bezpośrednio przy białym kamieniu (góra, dół, lewo lub prawo — nie po skosie).',
          en: 'Tap one of the 4 green dots directly adjacent to the white stone (up, down, left, or right — not diagonally).',
        },
        explanation: {
          pl: 'Świetnie! Biały kamień ma teraz już tylko 3 zielone oddechy. Gdy zabierzesz przeciwnikowi wszystkie oddechy, kamień zostanie zbity.',
          en: 'Great! The white stone now has only 3 green liberties left. Once every liberty is filled, the stone is captured.',
        },
        acceptedMoves: [
          { x: 2, y: 1 },
          { x: 2, y: 3 },
          { x: 1, y: 2 },
          { x: 3, y: 2 },
        ],
        solvedDynamicOverlays: { showLiberties: 'white' },
      },
      {
        id: 'l1-s3',
        kind: 'interactive',
        title: {
          pl: 'Łańcuchy kamieni (Grupy)',
          en: 'Chains (Connected Groups)',
        },
        concept: {
          pl: 'Gdy dwa kamienie tego samego koloru stoją bezpośrednio obok siebie na linii (poziomo lub pionowo), łączą się w jeden „łańcuch” (grupę).\n\nPołączone kamienie działają jak jeden organizm: dzielą wspólne oddechy, dzięki czemu trudniej je otoczyć i zbić.',
          en: 'When two stones of the same color stand directly next to each other along a line (horizontally or vertically), they form a single “chain” (group).\n\nConnected stones act as one unit: they share all their liberties, making them much stronger.',
        },
        boardSize: 5,
        initialState: { black: 'cc' },
        dynamicOverlays: { showLiberties: 'black', showChains: 'black' },
        annotations: [
          { x: 2, y: 1, kind: 'target' },
          { x: 2, y: 3, kind: 'target' },
          { x: 1, y: 2, kind: 'target' },
          { x: 3, y: 2, kind: 'target' },
        ],
        prompt: {
          pl: 'Postaw drugi czarny kamień obok środka (na jednym z zaznaczonych przecięć), aby połączyć oba kamienie w łańcuch.',
          en: 'Place a second black stone right next to the center (on a highlighted point) to link them into a chain.',
        },
        wrongHint: {
          pl: 'Kamienie łączą się tylko w pionie lub poziomie — dotknij jednego z 4 zaznaczonych pól bezpośrednio obok czarnego kamienia.',
          en: 'Stones only connect horizontally or vertically — tap one of the 4 highlighted intersections directly beside the black stone.',
        },
        explanation: {
          pl: 'Spójrz na planszę: zielony mostek połączył oba kamienie w jeden łańcuch, który ma teraz aż 6 wspólnych oddechów zamiast 4!',
          en: 'Look at the board: the green bridge joined both stones into one chain that now shares 6 liberties instead of 4!',
        },
        acceptedMoves: [
          { x: 2, y: 1 },
          { x: 2, y: 3 },
          { x: 1, y: 2 },
          { x: 3, y: 2 },
        ],
        solvedDynamicOverlays: { showLiberties: 'black', showChains: 'black' },
      },
      {
        id: 'l1-s4',
        kind: 'interactive',
        title: {
          pl: 'Przekątna nie łączy — przecinanie',
          en: 'Diagonals Don’t Connect — Cutting',
        },
        concept: {
          pl: 'Uwaga na częsty błąd początkujących: kamienie stojące po przekątnej (na skos) NIE tworzą łańcucha! To dwa osobne, słabsze kamienie.\n\nWolne przecięcia między nimi to „punkty cięcia”. Jeśli przeciwnik zajmie oba, kamienie zostają całkowicie rozdzielone.',
          en: 'Watch out for a common beginner mistake: stones placed diagonally are NOT connected! They remain two separate, weaker groups.\n\nThe intersections between them are “cutting points.” Occupying both completely splits the stones apart.',
        },
        boardSize: 5,
        initialState: {
          white: 'bbcc',
          black: 'cb',
        },
        connections: [{ from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, kind: 'cut' }],
        annotations: [{ x: 1, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Białe kamienie na B4 i C3 stoją tylko po przekątnej. Zagraj w zaznaczony punkt cięcia (B3), aby całkowicie je rozdzielić!',
          en: 'The white stones at B4 and C3 are only diagonal. Play on the highlighted cutting point (B3) to split them apart completely!',
        },
        wrongHint: {
          pl: 'Punkt cięcia leży na B3 — dokładnie między oboma białymi kamieniami, po lewej od C3.',
          en: 'The cutting point is at B3 — directly between both white stones, just left of C3.',
        },
        explanation: {
          pl: 'Brawo! Białe kamienie zostały rozcięte na dwie oddzielne grupy, każda ma teraz zaledwie po 2 oddechy i musi bronić się osobno.',
          en: 'Well done! White is now cut into two separate groups, each left with only 2 liberties and forced to survive on its own.',
        },
        acceptedMoves: [{ x: 1, y: 2 }],
        solvedDynamicOverlays: { showLiberties: 'white' },
      },
      {
        id: 'l1-s5',
        kind: 'interactive',
        title: {
          pl: 'Obrona przed cięciem — łączenie',
          en: 'Defending a Cut — Connecting',
        },
        concept: {
          pl: 'Skoro przecięcie rozdziela i osłabia kamienie, w drugą stronę równie ważne jest „łączenie” swoich kamieni, zanim przeciwnik zdąży je rozciąć.',
          en: 'Just as cutting weakens your opponent, “connecting” your own stones before they can be split keeps your position solid and safe.',
        },
        boardSize: 5,
        initialState: {
          black: 'bbcc',
          white: 'cb',
        },
        connections: [{ from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, kind: 'cut' }],
        annotations: [{ x: 1, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Teraz to Biały grozi rozcięciem Twoich czarnych kamieni (B4 i C3). Zagraj na B3, aby połączyć je w jeden silny łańcuch!',
          en: 'Now White threatens to cut your black stones (B4 and C3). Play at B3 to connect them into one strong chain!',
        },
        wrongHint: {
          pl: 'Połącz oba czarne kamienie na przecięciu B3 — tym samym, na które czyha Biały.',
          en: 'Connect both black stones at B3 — the exact cutting point White is aiming for.',
        },
        explanation: {
          pl: 'Idealnie! Trzy czarne kamienie tworzą teraz jeden spójny łańcuch z 6 wspólnymi oddechami. Przeciwnik nie może już ich rozdzielić.',
          en: 'Perfect! All three black stones now form a single unified chain with 6 shared liberties that White can no longer split.',
        },
        acceptedMoves: [{ x: 1, y: 2 }],
        solvedDynamicOverlays: { showLiberties: 'black', showChains: 'black' },
      },
    ],
  },
  {
    id: 'lesson-2-atari',
    order: 2,
    title: {
      pl: '2. Atari, bicie i ucieczka',
      en: '2. Atari, Capturing & Escaping',
    },
    summary: {
      pl: 'Co oznacza Atari (!), jak zbić kamień lub cały łańcuch i jak uciec przed biciem.',
      en: 'What Atari (!) means, capturing stones or whole chains, and escaping danger.',
    },
    steps: [
      {
        id: 'l2-s1',
        kind: 'interactive',
        title: {
          pl: 'Czym jest Atari? Zbij kamień',
          en: 'What Is Atari? Capture the Stone',
        },
        concept: {
          pl: '„Atari” to japońskie określenie sytuacji alarmowej: kamień lub cały łańcuch ma już tylko JEDEN ostatni oddech (oznaczamy to czerwonym wykrzyknikiem „!”).\n\nJeśli zamkniesz ten ostatni oddech, kamień zostaje zbity — znika z planszy i staje się Twoim „jeńcem” (wartym 1 punkt na końcu gry).',
          en: '“Atari” is the Japanese warning term meaning a stone or chain has only ONE liberty left (marked with a red “!” badge).\n\nFilling that last liberty captures the stone — it is removed from the board as a “prisoner” worth 1 point at the end of the game.',
        },
        boardSize: 5,
        initialState: {
          white: 'cc',
          black: 'cbcdbc',
        },
        dynamicOverlays: { showLiberties: 'white', showAtari: 'white' },
        annotations: [{ x: 3, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Biały kamień ze znakiem „!” jest w Atari — został mu jedyny oddech na D3. Zamknij go, aby zbić kamień!',
          en: 'The white stone with “!” is in Atari — only one liberty remains at D3. Fill it to capture the stone!',
        },
        wrongHint: {
          pl: 'Dotknij ostatniego wolnego oddechu białego kamienia na D3 (zaznaczonego zieloną kropką w czerwonym kółku).',
          en: 'Tap the white stone’s last liberty at D3 (marked by the green dot inside the red ring).',
        },
        explanation: {
          pl: 'Świetnie! Biały kamień stracił ostatni oddech i zniknął z planszy jako Twój jeniec.',
          en: 'Great! The white stone lost its final liberty and was captured as your prisoner.',
        },
        acceptedMoves: [{ x: 3, y: 2 }],
      },
      {
        id: 'l2-s2',
        kind: 'interactive',
        title: {
          pl: 'Bicie całego łańcucha naraz',
          en: 'Capturing an Entire Chain',
        },
        concept: {
          pl: 'Ponieważ kamienie w łańcuchu dzielą wspólne oddechy, cały łańcuch przeżywa lub ginie razem. Gdy grupie zostanie tylko 1 wspólny oddech, każdy jej kamień jest w Atari!',
          en: 'Because stones in a chain share liberties, the whole chain lives or dies together. When only 1 shared liberty remains, every stone in that chain is in Atari!',
        },
        boardSize: 5,
        initialState: {
          white: 'bccc',
          black: 'bbcbacbdcd',
        },
        dynamicOverlays: {
          showLiberties: 'white',
          showAtari: 'white',
          showChains: 'white',
        },
        annotations: [{ x: 3, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Oba białe kamienie (B3 i C3) tworzą jeden łańcuch w Atari. Zamknij ich jedyny wspólny oddech na D3, aby zbić oba naraz!',
          en: 'Both white stones (B3 and C3) form one chain in Atari. Fill their single shared liberty at D3 to capture both at once!',
        },
        wrongHint: {
          pl: 'Ostatni wspólny oddech całej białej dwójki znajduje się na D3.',
          en: 'The sole remaining liberty for the entire white chain is at D3.',
        },
        explanation: {
          pl: 'Zbiłeś dwa kamienie jednym ruchem! Im większy łańcuch straci ostatni oddech, tym większą nagrodę zdobywa atakujący.',
          en: 'You captured two stones in a single move! The larger the chain that runs out of liberties, the bigger the capture.',
        },
        acceptedMoves: [{ x: 3, y: 2 }],
      },
      {
        id: 'l2-s3',
        kind: 'interactive',
        title: {
          pl: 'Ucieczka z Atari (wydłużenie)',
          en: 'Escaping Atari (Extending)',
        },
        concept: {
          pl: 'Gdy to Twój kamień wpada w Atari („!”), często możesz go uratować! Jeśli zagrasz w jego jedyny wolny oddech i połączysz go z otwartą przestrzenią, łańcuch zyska nowe oddechy i wyjdzie z zagrożenia.',
          en: 'When your own stone falls into Atari (“!”), you don’t have to give it up! Extending into its last liberty opens up new neighboring intersections, giving your chain fresh liberties.',
        },
        boardSize: 5,
        initialState: {
          black: 'cc',
          white: 'cbcdbc',
        },
        dynamicOverlays: { showLiberties: 'black', showAtari: 'black' },
        annotations: [{ x: 3, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Twój czarny kamień na C3 jest w Atari! Ucieknij, wydłużając go w jego ostatni oddech (D3).',
          en: 'Your black stone at C3 is in Atari! Escape by extending into its last liberty (D3).',
        },
        wrongHint: {
          pl: 'Aby uciec, połącz się z zagrożonym kamieniem, stawiając czarny kamień na D3.',
          en: 'To escape, extend directly from the threatened stone by playing at D3.',
        },
        explanation: {
          pl: 'Znak alarmu zniknął! Twój dwukamieniowy łańcuch otworzył się na pustą część planszy i ma teraz 3 bezpieczne oddechy.',
          en: 'The Atari warning is gone! Your two-stone chain reached open space and now enjoys 3 healthy liberties.',
        },
        acceptedMoves: [{ x: 3, y: 2 }],
        solvedDynamicOverlays: { showLiberties: 'black', showChains: 'black' },
      },
      {
        id: 'l2-s4',
        kind: 'interactive',
        title: {
          pl: 'Narożnik i krawędź — mniej oddechów',
          en: 'Corners & Edges Have Fewer Liberties',
        },
        concept: {
          pl: 'Krawędzie planszy działają jak darmowa ściana. Kamień w narożniku ma od początku tylko 2 oddechy, więc wystarczą zaledwie 2 kamienie przeciwnika, by go otoczyć.',
          en: 'The edges of the board act like built-in walls. A corner stone begins with only 2 liberties, so it takes just 2 enemy stones to capture it.',
        },
        boardSize: 5,
        initialState: {
          white: 'aa',
          black: 'ba',
        },
        dynamicOverlays: { showLiberties: 'white', showAtari: 'white' },
        annotations: [{ x: 0, y: 1, kind: 'target' }],
        prompt: {
          pl: 'Biały kamień w narożniku A5 ma już zablokowane jedno wyjście i jest w Atari. Zbij go na A4!',
          en: 'The white stone in corner A5 already has one exit blocked and is in Atari. Capture it at A4!',
        },
        wrongHint: {
          pl: 'Zamknij ostatni oddech narożnego kamienia na polu A4 (tuż pod A5).',
          en: 'Fill the corner stone’s last liberty at A4 (directly below A5).',
        },
        explanation: {
          pl: 'Rogi i krawędzie wymagają najmniej kamieni do otoczenia terytorium — właśnie dlatego partie Go niemal zawsze zaczynają się w narożnikach!',
          en: 'Corners and edges require the fewest stones to enclose territory — which is why Go games almost always begin in the corners!',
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
      pl: 'Czym jest ruch samobójczy, kiedy bicie go wyprzedza oraz jak działa zasada Ko.',
      en: 'What suicide is, the capture exception, and how the Ko rule stops loops.',
    },
    steps: [
      {
        id: 'l3-s1',
        kind: 'interactive',
        title: {
          pl: 'Zakaz samobójstwa — i wyjątek bicia',
          en: 'The No-Suicide Rule — And Capture Exception',
        },
        concept: {
          pl: 'W Go nie wolno postawić kamienia w miejscu, gdzie od razu miałby zero oddechów — to tzw. „ruch samobójczy”.\n\nJest jednak jeden kluczowy wyjątek: jeśli taki ruch NATYCHMIAST zbija kamień przeciwnika, od razu zyskujesz oddechy po zbitym kamieniu — dlatego bicie jest w pełni legalne!',
          en: 'In Go, you cannot place a stone where it would immediately have zero liberties — this is called “suicide.”\n\nHowever, there is one vital exception: if that move IMMEDIATELY captures enemy stones, it opens up liberties right away — so capturing is 100% legal!',
        },
        boardSize: 5,
        initialState: {
          white: 'baab',
          black: 'cabb',
        },
        dynamicOverlays: { showAtari: 'white', showLiberties: 'white' },
        annotations: [{ x: 0, y: 0, kind: 'target' }],
        prompt: {
          pl: 'Punkt A5 jest otoczony przez Białe, ale biały kamień na B5 jest w Atari („!”). Zagraj w róg A5 — bicie ma pierwszeństwo przed zakazem samobójstwa!',
          en: 'Corner A5 is surrounded by White, yet the white stone at B5 is in Atari (“!”). Play at A5 — capturing takes priority over suicide!',
        },
        wrongHint: {
          pl: 'Nie bój się narożnika A5 — postaw tam czarny kamień, aby zbić białego z B5.',
          en: 'Don’t fear corner A5 — place a black stone there to capture the white stone at B5.',
        },
        explanation: {
          pl: 'Dokładnie tak! Czarny kamień na A5 zbił białego z B5 i natychmiast zyskał nowy zielony oddech na zwolnionym polu B5.',
          en: 'Exactly right! Black at A5 captured White at B5 and immediately gained a fresh green liberty on the vacated B5 intersection.',
        },
        acceptedMoves: [{ x: 0, y: 0 }],
        solvedDynamicOverlays: { showLiberties: 'black' },
      },
      {
        id: 'l3-s2',
        kind: 'interactive',
        title: {
          pl: 'Zasada Ko — zakaz nieskończonej pętli',
          en: 'The Ko Rule — Preventing Infinite Loops',
        },
        concept: {
          pl: '„Ko” (jap. „wieczność”) to symetryczny kształt, w którym gracze mogliby w nieskończoność odbijać sobie ten sam pojedynczy kamień.\n\nZasada Ko zabrania powtórzenia poprzedniej pozycji na planszy: po zbiciu w Ko przeciwnik NIE może odbić natychmiast — musi najpierw zagrać przynajmniej jeden ruch gdzie indziej (tzw. groźbę Ko).',
          en: '“Ko” (Japanese for “eternity”) is a symmetric shape where both players could endlessly recapture a single stone back and forth.\n\nThe Ko rule forbids repeating the previous board position: after a Ko capture, your opponent CANNOT recapture immediately — they must play elsewhere first (a “Ko threat”).',
        },
        boardSize: 5,
        initialState: {
          black: 'cbcdbc',
          white: 'ccdbddec',
        },
        dynamicOverlays: { showAtari: 'white', showLiberties: 'white' },
        annotations: [{ x: 3, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Oto klasyczny kształt Ko. Biały kamień na C3 jest w Atari — zbij go, grając na D3!',
          en: 'Here is a classic Ko shape. White at C3 is in Atari — capture it by playing at D3!',
        },
        wrongHint: {
          pl: 'Zbij białego kamienia z C3, zamykając jego ostatni oddech na D3.',
          en: 'Capture the white stone on C3 by filling its last liberty at D3.',
        },
        explanation: {
          pl: 'Zbiłeś w Ko! Twój kamień na D3 sam znalazł się w Atari, ale pole C3 (oznaczone „×”) jest teraz ZABLOKOWANE dla Białych na jeden ruch. Biały musi zagrać w innym miejscu planszy.',
          en: 'Ko captured! Although your stone at D3 is now in Atari, C3 (marked “×”) is BANNED for White on the next turn. White must play elsewhere first.',
        },
        acceptedMoves: [{ x: 3, y: 2 }],
        solvedDynamicOverlays: { showAtari: 'black' },
        solvedAnnotations: [{ x: 2, y: 2, kind: 'forbidden' }],
      },
      {
        id: 'l3-s3',
        kind: 'interactive',
        title: {
          pl: 'Zakończenie Ko (połączenie)',
          en: 'Ending a Ko (Connecting)',
        },
        concept: {
          pl: 'Gdy przeciwnik nie mógł odbić w Ko i zagrał w innym miejscu planszy, teraz tura wraca do Ciebie. Możesz wypełnić punkt Ko, łącząc swoje kamienie i zamykając walkę na stałe!',
          en: 'Since your opponent had to play elsewhere, the turn is back to you. Filling the Ko intersection connects your stones and ends the Ko fight permanently!',
        },
        boardSize: 5,
        initialState: {
          black: 'cbcdbcdc',
          white: 'dbddecaa',
        },
        dynamicOverlays: { showAtari: 'black' },
        annotations: [{ x: 2, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Biały musiał zagrać w narożniku A5. Teraz Twoja kolej — połącz na C3, aby uratować swój kamień w Atari i zamknąć Ko na zawsze!',
          en: 'White had to play away in corner A5. Now it’s your turn — connect at C3 to save your stone in Atari and end the Ko!',
        },
        wrongHint: {
          pl: 'Wypełnij środek C3, aby połączyć wszystkie 4 czarne kamienie w jedną bezpieczną grupę.',
          en: 'Fill the center intersection C3 to connect all 4 black stones into one solid chain.',
        },
        explanation: {
          pl: 'Walka Ko zakończona! Twoje kamienie są teraz połączone w solidny łańcuch, a znak Atari zniknął.',
          en: 'The Ko is over! Your stones are now connected into a solid chain and the Atari danger is gone.',
        },
        acceptedMoves: [{ x: 2, y: 2 }],
        solvedDynamicOverlays: { showChains: 'black', showLiberties: 'black' },
      },
    ],
  },
  {
    id: 'lesson-4-two-eyes',
    order: 4,
    title: {
      pl: '4. Życie i śmierć — dwoje prawdziwych oczu',
      en: '4. Life & Death — Two True Eyes',
    },
    summary: {
      pl: 'Czym jest oko, dlaczego jedno oko ginie, jak zbudować dwoje oczu i rozpoznać fałszywe oko.',
      en: 'What an eye is, why one eye dies, how to build two true eyes, and spotting false eyes.',
    },
    steps: [
      {
        id: 'l4-s1',
        kind: 'intro',
        title: {
          pl: 'Czym jest oko — i dlaczego jedno nie wystarcza?',
          en: 'What Is an Eye — And Why One Isn’t Enough?',
        },
        concept: {
          pl: '„Oko” to wolne przecięcie otoczone w całości przez kamienie jednego koloru.\n\nDlaczego grupa z JEDNYM okiem nadal może zostać zbita? Spójrz na planszę: gdy Białe otoczą grupę z zewnątrz, jedyne oko (A5) staje się jej ostatnim oddechem. Cała grupa wpada w Atari („!”), więc zagranie Białych na A5 jest legalnym biciem, a nie samobójstwem!',
          en: 'An “eye” is an empty intersection completely enclosed by stones of one color.\n\nWhy can a group with only ONE eye still be captured? Look at the board: once White surrounds the outside, that single eye (A5) becomes the group’s last liberty. The whole group falls into Atari (“!”), so White playing A5 is a legal capture, not suicide!',
        },
        boardSize: 5,
        initialState: {
          black: 'baabbb',
          white: 'cacbacbc',
        },
        dynamicOverlays: { showAtari: 'black', showChains: 'black' },
        annotations: [{ x: 0, y: 0, kind: 'forbidden' }],
        prompt: {
          pl: 'Wniosek: jedna przestrzeń w środku grupy nie gwarantuje życia. Zobaczmy teraz, dlaczego DWOJE osobnych oczu czyni grupę nieśmiertelną!',
          en: 'Takeaway: a single empty space inside a group cannot keep it alive. Next, let’s see why TWO separate eyes make a group uncapturable!',
        },
        explanation: {
          pl: 'Przejdźmy do zbudowania dwojga prawdziwych oczu!',
          en: 'Let’s build two true eyes next!',
        },
        acceptedMoves: [],
      },
      {
        id: 'l4-s2',
        kind: 'interactive',
        title: {
          pl: 'Zbuduj dwoje prawdziwych oczu',
          en: 'Build Two True Eyes',
        },
        concept: {
          pl: 'Jeśli jedna grupa ma DWOJE osobnych oczu, jest w 100% nieśmiertelna (mówimy, że „żyje”).\n\nAby ją zbić, przeciwnik musiałby wypełnić oboje oczu jednocześnie, a wolno zagrać tylko jeden kamień na turę. Zagranie w którekolwiek z oczu pozostawia drugie oko jako oddech — więc jest zakazanym ruchem samobójczym!',
          en: 'When a single group has TWO separate eyes, it is 100% uncapturable (we say it is “alive”).\n\nTo capture it, your opponent would have to fill both eyes simultaneously, which is impossible in one turn. Playing into either eye leaves the other eye as a liberty — making it illegal suicide!',
        },
        boardSize: 7,
        initialState: {
          black: 'daabbbcbdb',
          white: 'eaebecdcccbcac',
        },
        dynamicOverlays: { showChains: 'black' },
        annotations: [{ x: 1, y: 0, kind: 'target' }],
        prompt: {
          pl: 'Twoja czarna grupa jest otoczona z zewnątrz, ale ma 3 wolne punkty u góry (A7–C7). Zagraj w środek (B7), aby podzielić tę przestrzeń na dwoje prawdziwych oczu!',
          en: 'Your black group is surrounded outside, with 3 empty points along the top (A7–C7). Play the middle point (B7) to split them into two true eyes!',
        },
        wrongHint: {
          pl: 'Zagraj dokładnie w środku pustej przestrzeni — na polu B7, między A7 a C7.',
          en: 'Play right in the center of the empty space — at B7, between A7 and C7.',
        },
        explanation: {
          pl: 'Grupa żyje na stałe! Oboje zielonych oczu (A7 i C7) jest w pełni bezpiecznych — Biały nigdy nie zdoła zbić tych kamieni.',
          en: 'Unconditionally alive! Both green eyes (A7 and C7) are completely secure — White can never capture this group.',
        },
        acceptedMoves: [{ x: 1, y: 0 }],
        solvedDynamicOverlays: { showChains: 'black' },
        solvedAnnotations: [
          { x: 0, y: 0, kind: 'eye' },
          { x: 2, y: 0, kind: 'eye' },
        ],
      },
      {
        id: 'l4-s3',
        kind: 'interactive',
        title: {
          pl: 'Fałszywe oko — jak rozpoznać pułapkę?',
          en: 'False Eyes — Spot and Fix the Trap',
        },
        concept: {
          pl: 'Nie każde puste miejsce otoczone kamieniami to prawdziwe oko! Jeśli w rogu po przekątnej oka jest luka i przeciwnik może wrzucić tam kamień, dając Atari jednemu z kamieni ściany — zmusi Cię do zasypania własnego oka. Taką pułapkę nazywamy „fałszywym okiem”.',
          en: 'Not every surrounded empty point is a true eye! If a diagonal corner of the eye is open and your opponent can play there to put a wall stone in Atari, they will force you to fill your own eye. That trap is called a “false eye.”',
        },
        boardSize: 7,
        initialState: {
          black: 'baabbbdacb',
          white: 'eaebecdcccbcac',
        },
        dynamicOverlays: { showChains: 'black' },
        connections: [{ from: { x: 3, y: 0 }, to: { x: 2, y: 1 }, kind: 'cut' }],
        annotations: [
          { x: 0, y: 0, kind: 'eye' },
          { x: 2, y: 0, kind: 'label', label: '?' },
          { x: 3, y: 1, kind: 'target' },
        ],
        prompt: {
          pl: 'Oko A7 jest prawdziwe, ale drugie oko (C7 ze znakiem „?”) jest zagrożone — jeśli Biały zagra na D6, zamieni C7 w fałszywe oko! Zamknij przekątną na D6, aby uratować drugie oko.',
          en: 'Eye A7 is true, but the second eye (C7 marked “?”) is in danger — if White plays D6, C7 becomes a false eye! Protect the diagonal at D6 to make both eyes true.',
        },
        wrongHint: {
          pl: 'Połącz kamień D7 z resztą grupy, grając na przecięciu D6 (w czerwonym kółku).',
          en: 'Connect stone D7 to the rest of your group by playing at D6 (inside the red ring).',
        },
        explanation: {
          pl: 'Świetna obrona! Kamień D7 połączył się z całą grupą, dzięki czemu zarówno A7, jak i C7 są teraz w 100% prawdziwymi oczami.',
          en: 'Great defense! Stone D7 is now firmly connected to the group, making both A7 and C7 100% true eyes.',
        },
        acceptedMoves: [{ x: 3, y: 1 }],
        solvedDynamicOverlays: { showChains: 'black' },
        solvedAnnotations: [
          { x: 0, y: 0, kind: 'eye' },
          { x: 2, y: 0, kind: 'eye' },
        ],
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
      pl: 'Jak działa pasowanie, obliczanie terytorium, Komi (6,5 pkt) i domykanie granic.',
      en: 'How passing, territory counting, Komi (6.5 pts), and sealing borders work.',
    },
    steps: [
      {
        id: 'l5-s1',
        kind: 'intro',
        title: {
          pl: 'Jak liczymy punkty i czym jest Komi?',
          en: 'How Scoring Works & What Is Komi?',
        },
        concept: {
          pl: 'Partia kończy się, gdy wszystkie granice są szczelne i obaj gracze po kolei spasują (uznają, że żaden kolejny ruch nie daje już korzyści).\n\nKażde otoczone puste przecięcie (terytorium) oraz każdy zbity jeniec to 1 punkt. Ponieważ Czarne wykonują pierwszy ruch w partii, Białe dostają rekompensatę „Komi” (zwykle 6,5 pkt — połówka punktu wyklucza remisy!).',
          en: 'A game ends once all borders are sealed and both players pass consecutively (agreeing no useful moves remain).\n\nEach surrounded empty point (territory) plus each captured prisoner scores 1 point. Because Black gets the advantage of moving first, White receives “Komi” compensation (usually 6.5 points — the half-point prevents ties!).',
        },
        boardSize: 5,
        initialState: {
          black: 'cabacccdce',
          white: 'dadbdcddde',
        },
        annotations: FIVE_BY_FIVE_TERRITORY_ANNOTATIONS,
        prompt: {
          pl: 'Przykład z planszy powyżej: Czarne mają 10 pkt terytorium (czarne kwadraty), a Białe 5 pkt + 6,5 Komi = 11,5 pkt. Białe wygrywają o 1,5 punktu!',
          en: 'Example above: Black has 10 pts of territory (dark squares) while White has 5 pts + 6.5 Komi = 11.5 pts. White wins by 1.5 points!',
        },
        explanation: {
          pl: 'Przejdźmy teraz do praktyki domykania granic terytorium.',
          en: 'Now let’s practice sealing territory borders cleanly.',
        },
        acceptedMoves: [],
      },
      {
        id: 'l5-s2',
        kind: 'interactive',
        title: {
          pl: 'Domknij granicę terytorium',
          en: 'Seal Your Territory Border',
        },
        concept: {
          pl: 'Puste pola liczą się jako Twoje terytorium TYLKO wtedy, gdy otaczająca je ściana jest całkowicie szczelna. Jedna dziura w granicy pozwala przeciwnikowi wtargnąć do środka i zniszczyć Twoje punkty!',
          en: 'Empty points only count as your territory when their surrounding border is completely sealed. Even a single gap lets your opponent invade and wipe out your points!',
        },
        boardSize: 5,
        initialState: {
          black: 'cabaccce',
          white: 'dadbdcddde',
        },
        annotations: [{ x: 2, y: 3, kind: 'target' }],
        prompt: {
          pl: 'W czarnej ścianie po lewej jest jedna luka na C2. Domknij granicę, zanim spasujesz!',
          en: 'Black’s wall on the left has a single gap at C2. Seal the border before passing!',
        },
        wrongHint: {
          pl: 'Załataj lukę dokładnie w czarnej linii granicznej — na polu C2.',
          en: 'Patch the exact gap in Black’s border wall at C2.',
        },
        explanation: {
          pl: 'Granica jest teraz w 100% szczelna — wszystkie 10 pól po lewej bezpiecznie należy do Czarnych. Teraz można bezpiecznie spasować!',
          en: 'The border is now 100% sealed — all 10 intersections on the left belong safely to Black. Now it is safe to pass!',
        },
        acceptedMoves: [{ x: 2, y: 3 }],
        solvedAnnotations: FIVE_BY_FIVE_TERRITORY_ANNOTATIONS,
      },
      {
        id: 'l5-s3',
        kind: 'interactive',
        title: {
          pl: 'Nie graj bez potrzeby w swoim terytorium',
          en: 'Don’t Fill Inside Your Own Territory',
        },
        concept: {
          pl: 'Ważna zasada liczenia: każdy kamień postawiony bez potrzeby wewnątrz własnego bezpiecznego terytorium ZMNIEJSZA je o 1 punkt! Zamiast marnować ruch u siebie, zajmuj ostatnie wolne punkty na granicy.',
          en: 'Key scoring rule: every unnecessary stone you place inside your own safe territory REDUCES your score by 1 point! Always finish border points instead of filling your own territory.',
        },
        boardSize: 5,
        initialState: {
          black: 'cabacccd',
          white: 'dadbdcdd',
        },
        annotations: [
          { x: 0, y: 2, kind: 'forbidden' },
          { x: 2, y: 4, kind: 'target' },
        ],
        prompt: {
          pl: 'Unikaj stawiania kamienia na A3 (krzyżyk „×” — straciłbyś 1 pkt własnego terytorium). Zamiast tego domknij granicę na dolnej krawędzi C1!',
          en: 'Avoid playing inside your territory at A3 (marked “×” — you would lose 1 point). Instead, seal the bottom edge border at C1!',
        },
        wrongHint: {
          pl: 'Zagraj na dolnej krawędzi C1, aby zamknąć ścianę bez utraty punktów w środku terytorium.',
          en: 'Play on the bottom edge at C1 to close the wall without wasting a point inside your territory.',
        },
        explanation: {
          pl: 'Świetnie! Domknąłeś granicę na C1 i zachowałeś pełne 10 punktów terytorium po lewej.',
          en: 'Nicely done! You sealed the border at C1 and kept all 10 territory points intact on the left.',
        },
        acceptedMoves: [{ x: 2, y: 4 }],
        solvedAnnotations: FIVE_BY_FIVE_TERRITORY_ANNOTATIONS,
      },
    ],
  },
  {
    id: 'lesson-6-tactics',
    order: 6,
    title: {
      pl: '6. Pierwsze taktyki: Drabinka i Sieć',
      en: '6. First Tactics: Ladder & Net',
    },
    summary: {
      pl: 'Dwie podstawowe techniki łapania kamieni: Drabinka (Shicho) i Sieć (Geta).',
      en: 'Two foundational capturing techniques: the Ladder (Shicho) and the Net (Geta).',
    },
    steps: [
      {
        id: 'l6-s1',
        kind: 'interactive',
        title: {
          pl: 'Drabinka (Shicho) — pierwszy ruch',
          en: 'The Ladder (Shicho) — First Move',
        },
        concept: {
          pl: '„Drabinka” (jap. Shicho) to seria naprzemiennych Atari, która spycha uciekający kamień przeciwnika zygzakiem aż do krawędzi planszy, gdzie nie może już uciec.\n\nZłota zasada: zawsze dawaj Atari z właściwej strony, kierując przeciwnika w stronę własnej ściany — tak, aby po wydłużeniu nadal miał tylko 2 oddechy!',
          en: 'A “Ladder” (Shicho) is a zigzag sequence of Ataris that chases an enemy stone all the way to the edge of the board where it runs out of room.\n\nGolden rule: always give Atari from the side that keeps the opponent pressed against your stones — so extending only gives them 2 liberties again!',
        },
        boardSize: 7,
        initialState: {
          white: 'cc',
          black: 'bccbdb',
        },
        dynamicOverlays: { showLiberties: 'white' },
        annotations: [{ x: 2, y: 3, kind: 'target' }],
        prompt: {
          pl: 'Biały kamień na C5 ma 2 oddechy (C4 i D5). Daj mu Atari od dołu (C4), aby zepchnąć go w stronę Twojego kamienia na D6!',
          en: 'White at C5 has 2 liberties (C4 and D5). Give Atari from below at C4 to push White into your stone at D6!',
        },
        wrongHint: {
          pl: 'Jeśli zagrasz na D5, Biały ucieknie na C4 i zyska aż 3 oddechy! Zamiast tego daj Atari od dołu na C4.',
          en: 'If you play D5, White escapes to C4 and gains 3 liberties! Give Atari from below at C4 instead.',
        },
        explanation: {
          pl: 'Biały wpadł w Atari („!”) i ma tylko jedno wyjście — D5. Zobaczmy, co się stanie, gdy spróbuje tam uciec!',
          en: 'White is in Atari (“!”) with only one exit at D5. Let’s see what happens when White tries to run!',
        },
        acceptedMoves: [{ x: 2, y: 3 }],
        solvedDynamicOverlays: { showLiberties: 'white', showAtari: 'white' },
      },
      {
        id: 'l6-s2',
        kind: 'interactive',
        title: {
          pl: 'Drabinka — pogoń zygzakiem',
          en: 'The Ladder — Zigzag Pursuit',
        },
        concept: {
          pl: 'Biały wydłużył się na D5, ale dzięki Twojemu kamieniowi na D6 jego dwukamieniowy łańcuch nadal ma tylko 2 oddechy (E5 i D4). Kontynuuj pogoń zygzakiem!',
          en: 'White extended to D5, yet thanks to your stone at D6, the two-stone white chain STILL has only 2 liberties (E5 and D4). Keep chasing in a zigzag!',
        },
        boardSize: 7,
        initialState: {
          white: 'ccdc',
          black: 'bccbdbcd',
        },
        dynamicOverlays: { showLiberties: 'white', showChains: 'white' },
        annotations: [{ x: 4, y: 2, kind: 'target' }],
        prompt: {
          pl: 'Daj ponowne Atari od prawej (E5), aby zmusić Białe do ruchu w dół na D4 — z powrotem w tylko 2 oddechy!',
          en: 'Give Atari again from the right (E5) to force White downward to D4 — trapped with only 2 liberties once more!',
        },
        wrongHint: {
          pl: 'Zagraj na E5 (na prawo od D5) — wtedy Biały po zejściu na D4 wciąż nie wyrwie się z drabinki.',
          en: 'Play at E5 (right of D5) so that even after extending to D4, White remains trapped in the ladder.',
        },
        explanation: {
          pl: 'Tak działa Drabinka! Oba białe kamienie znowu są w Atari („!”) i w ten sposób możesz gonić je zygzakiem aż do krawędzi planszy.',
          en: 'That’s the Ladder! Both white stones are in Atari (“!”) again, and you can zigzag them all the way to the board edge.',
        },
        acceptedMoves: [{ x: 4, y: 2 }],
        solvedDynamicOverlays: {
          showLiberties: 'white',
          showAtari: 'white',
          showChains: 'white',
        },
      },
      {
        id: 'l6-s3',
        kind: 'interactive',
        title: {
          pl: 'Sieć (Geta) — łapanie bez dotykania',
          en: 'The Net (Geta) — Trapping Without Contact',
        },
        concept: {
          pl: 'Czasem drabinka nie działa (np. gdy na jej trasie stoi pomocny kamień przeciwnika). Wtedy sięgamy po „Sieć” (jap. Geta): zamiast dotykać kamienia wroga, stawiamy kamień luźno po przekątnej, odcinając mu obie drogi ucieczki naraz!',
          en: 'Sometimes a ladder fails (for instance, if an enemy stone waits along its path). Then we use a “Net” (Geta): instead of touching the enemy stone, we play loosely on the diagonal, cutting off both escape routes at once!',
        },
        boardSize: 7,
        initialState: {
          white: 'cc',
          black: 'bccbdbbd',
        },
        dynamicOverlays: { showLiberties: 'white' },
        annotations: [{ x: 3, y: 3, kind: 'target' }],
        prompt: {
          pl: 'Biały kamień na C5 próbuje uciec przez D5 lub C4. Zamiast go dotykać, zarzuć Sieć po przekątnej na D4!',
          en: 'White at C5 wants to escape through D5 or C4. Instead of touching it directly, cast a Net diagonally at D4!',
        },
        wrongHint: {
          pl: 'Postaw czarny kamień luźno po przekątnej od C5 — dokładnie na przecięciu D4.',
          en: 'Place a black stone loosely diagonal to C5 — right on intersection D4.',
        },
        explanation: {
          pl: 'Mistrzowska Sieć (Geta)! Obie drogi ucieczki (oznaczone „×”) są odcięte — dokądkolwiek Biały ucieknie, w następnym ruchu natychmiast wpadnie w Atari i zginie. Jesteś gotowy na zadania Tsumego!',
          en: 'A textbook Net (Geta)! Both escape routes (marked “×”) are sealed — whichever way White tries to run, your next move immediately puts them in Atari. You’re ready for Tsumego puzzles!',
        },
        acceptedMoves: [{ x: 3, y: 3 }],
        solvedAnnotations: [
          { x: 3, y: 2, kind: 'forbidden' },
          { x: 2, y: 3, kind: 'forbidden' },
        ],
      },
    ],
  },
];
