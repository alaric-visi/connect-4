/*
 * Builds the opening book for the Perfect level: the best move for the computer
 * in every position it can face early in a game, before the in-browser solver is
 * quick enough to work it out live.
 *
 * Same bitboards, key and search as src/ai/position.ts and src/ai/solver.ts,
 * in C because the book takes many weak solves of early positions.
 *
 *   cc -O3 -march=native -o book tools/book.c
 *   ./book first 11 > book-first.txt     # computer moves first
 *   ./book second 10 > book-second.txt   # computer moves second
 *
 * A third argument names an earlier output whose entries are reused, to resume.
 *   node tools/pack-book.mjs 11 book-first.txt book-second.txt > src/ai/openingBook.json
 *
 * Each output line is "<key> <column>", where key is the position's key or its
 * mirror image's, whichever is smaller, and column (0-6) is for that orientation.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define WIDTH 7
#define HEIGHT 6
#define H1 7
#define CELLS 42
#define MIN_SCORE (-(CELLS / 2) + 3)
#define MAX_SCORE ((CELLS + 1) / 2 - 3)

typedef uint64_t bb;

static bb bottom_mask, board_mask, column_mask[WIDTH], top_mask[WIDTH];
static const int order[WIDTH] = {3, 2, 4, 1, 5, 0, 6};

typedef struct { bb cur, mask; int moves; } Position;

static bb winning_cells(bb p, bb mask) {
  bb r = (p << 1) & (p << 2) & (p << 3);
  for (int s = H1 - 1; s <= H1 + 1; s++) {
    bb q = (p << s) & (p << 2 * s);
    r |= q & (p << 3 * s);
    r |= q & (p >> s);
    q = (p >> s) & (p >> 2 * s);
    r |= q & (p << s);
    r |= q & (p >> 3 * s);
  }
  return r & (board_mask ^ mask);
}

static bb possible(const Position *P) { return (P->mask + bottom_mask) & board_mask; }
static int can_play(const Position *P, int c) { return (P->mask & top_mask[c]) == 0; }
static void play(Position *P, bb move) { P->cur ^= P->mask; P->mask |= move; P->moves++; }
static void play_col(Position *P, int c) { play(P, possible(P) & column_mask[c]); }
static int can_win_next(const Position *P) { return (winning_cells(P->cur, P->mask) & possible(P)) != 0; }
static int is_winning_move(const Position *P, int c) {
  return (winning_cells(P->cur, P->mask) & possible(P) & column_mask[c]) != 0;
}
static bb non_losing_moves(const Position *P) {
  bb poss = possible(P);
  bb opp = winning_cells(P->cur ^ P->mask, P->mask);
  bb forced = poss & opp;
  if (forced) {
    if (forced & (forced - 1)) return 0;
    poss = forced;
  }
  return poss & ~(opp >> 1);
}
static int move_score(const Position *P, bb move) {
  return __builtin_popcountll(winning_cells(P->cur | move, P->mask));
}
static bb key(const Position *P) { return P->cur + P->mask; }

static bb mirror(bb x) {
  bb m = 0;
  for (int c = 0; c < WIDTH; c++) m |= ((x >> (c * H1)) & 0x7f) << ((WIDTH - 1 - c) * H1);
  return m;
}

/* Transposition table, as in solver.ts. */
#define TT_SIZE 16777259u /* a prime above 2^24 */
static uint32_t *tt_keys;
static uint8_t *tt_vals;
static void tt_put(bb k, int v) { size_t i = k % TT_SIZE; tt_keys[i] = (uint32_t)k; tt_vals[i] = (uint8_t)v; }
static int tt_get(bb k) { size_t i = k % TT_SIZE; return tt_keys[i] == (uint32_t)k ? tt_vals[i] : 0; }

static unsigned long long nodes;

static int negamax(const Position *P, int alpha, int beta) {
  nodes++;
  bb next = non_losing_moves(P);
  if (!next) return -(CELLS - P->moves) / 2;
  if (P->moves >= CELLS - 2) return 0;
  int min = -(CELLS - 2 - P->moves) / 2;
  if (alpha < min) { alpha = min; if (alpha >= beta) return alpha; }
  int max = (CELLS - 1 - P->moves) / 2;
  if (beta > max) { beta = max; if (alpha >= beta) return beta; }
  bb k = key(P);
  int v = tt_get(k);
  if (v > MAX_SCORE - MIN_SCORE + 1) {
    min = v + 2 * MIN_SCORE - MAX_SCORE - 2;
    if (alpha < min) { alpha = min; if (alpha >= beta) return alpha; }
  } else if (v) {
    max = v + MIN_SCORE - 1;
    if (beta > max) { beta = max; if (alpha >= beta) return beta; }
  }
  bb moves[WIDTH]; int scores[WIDTH], n = 0;
  for (int i = WIDTH - 1; i >= 0; i--) {
    bb m = next & column_mask[order[i]];
    if (!m) continue;
    int s = move_score(P, m), at = n++;
    while (at > 0 && scores[at - 1] > s) { moves[at] = moves[at - 1]; scores[at] = scores[at - 1]; at--; }
    moves[at] = m; scores[at] = s;
  }
  for (int i = n - 1; i >= 0; i--) {
    Position P2 = *P;
    play(&P2, moves[i]);
    int s = -negamax(&P2, -beta, -alpha);
    if (s >= beta) { tt_put(k, s + MAX_SCORE - 2 * MIN_SCORE + 2); return s; }
    if (s > alpha) alpha = s;
  }
  tt_put(k, alpha - MIN_SCORE + 1);
  return alpha;
}

/* -1, 0 or 1 for the player to move. */
static int solve_weak(const Position *P) {
  if (can_win_next(P)) return 1;
  int min = -1, max = 1;
  while (min < max) {
    int med = min + (max - min) / 2;
    if (med <= 0 && min / 2 < med) med = min / 2;
    else if (med >= 0 && max / 2 > med) med = max / 2;
    int r = negamax(P, med, med + 1);
    if (r <= med) max = r; else min = r;
  }
  return min > 0 ? 1 : min < 0 ? -1 : 0;
}

/* Whether the player to move in child (after our move) is lost: we win. One null-window search. */
static int child_loses(const Position *child) {
  if (can_win_next(child)) return 0;
  return negamax(child, -1, 0) <= -1;
}

/* Whether the player to move in child can't win: we draw or better. */
static int child_cannot_win(const Position *child) {
  if (can_win_next(child)) return 0;
  return negamax(child, 0, 1) <= 0;
}

/*
 * How many moves the player to move needs to force a win (1: they can win now),
 * or cap + 1 if they need more than `cap`. Null-window searches from the fastest
 * win down: wins far ahead are pruned early, so this is cheap for small caps.
 */
static int moves_to_win(const Position *P, int cap) {
  if (can_win_next(P)) return 1;
  int fastest = (CELLS + 1 - P->moves) / 2;
  for (int k = 2; k <= cap; k++) {
    int s = fastest - (k - 1);
    if (s <= 0) break;
    if (negamax(P, s - 1, s) >= s) return k;
  }
  return cap + 1;
}

#define DEFENCE_CAP 12

/* In a lost position: the move that puts the loss furthest away (centre first among equals). */
static int defend(const Position *P, bb safe) {
  int best = -1, best_depth = -1;
  for (int i = 0; i < WIDTH; i++) {
    int c = order[i];
    if (!(safe & column_mask[c])) continue;
    Position child = *P;
    play_col(&child, c);
    int d = moves_to_win(&child, DEFENCE_CAP);
    if (d > best_depth) { best_depth = d; best = c; }
    if (d > DEFENCE_CAP) break;
  }
  return best;
}

/*
 * The book move. Tries for a win first (centre first), then a draw; in a lost
 * position, the move that puts the loss furthest away. `expected` is the known
 * value of the position (1, 0 or -1) when the theory gives it, or 2 if unknown:
 * then only moves that keep that value are looked for.
 */
static int best_move(const Position *P, int expected) {
  for (int i = 0; i < WIDTH; i++) if (can_play(P, order[i]) && is_winning_move(P, order[i])) return order[i];
  bb safe = non_losing_moves(P);
  int fallback = -1;
  for (int i = 0; i < WIDTH; i++) if (can_play(P, order[i])) { fallback = order[i]; break; }
  if (expected == 2 || expected == 1) {
    for (int i = 0; i < WIDTH; i++) {
      int c = order[i];
      if (!can_play(P, c) || !(safe & column_mask[c])) continue;
      Position child = *P;
      play_col(&child, c);
      if (child_loses(&child)) return c;
    }
  }
  if (expected == 2 || expected == 0) {
    for (int i = 0; i < WIDTH; i++) {
      int c = order[i];
      if (!can_play(P, c) || !(safe & column_mask[c])) continue;
      Position child = *P;
      play_col(&child, c);
      if (child_cannot_win(&child)) return c;
    }
  }
  if (safe) return defend(P, safe);
  return fallback;
}

/*
 * The known values of the first moves (Allen and Allis, 1988): the first player
 * wins only by starting in the centre; starting next to it draws; anywhere else
 * loses. That settles the empty board (play the centre) and the reply to 1. d
 * (every reply loses; defend in the centre), and tells the solver what to look
 * for after the other first moves. Proving these would take hours.
 * Returns the move, or -1 with *expected set (2: unknown).
 */
static int theory(const Position *P, int *expected) {
  *expected = 2;
  if (P->moves == 0) return 3;
  if (P->moves == 1) {
    for (int c = 0; c < WIDTH; c++) {
      if (P->mask != (1ULL << (c * H1))) continue;
      if (c == 3) return 3;
      *expected = (c == 2 || c == 4) ? 0 : 1;
    }
  }
  return -1;
}

/* Positions seen, by canonical key. */
typedef struct { bb key; int move; } Entry;
static Entry *seen; static size_t seen_n, seen_cap;
static int seen_find(bb k) { for (size_t i = 0; i < seen_n; i++) if (seen[i].key == k) return (int)i; return -1; }

int main(int argc, char **argv) {
  if (argc < 3) { fprintf(stderr, "usage: book first|second <plies>\n"); return 1; }
  int computer_first = strcmp(argv[1], "first") == 0;
  int plies = atoi(argv[2]);
  for (int c = 0; c < WIDTH; c++) {
    column_mask[c] = ((1ULL << HEIGHT) - 1) << (c * H1);
    top_mask[c] = 1ULL << (HEIGHT - 1 + c * H1);
    bottom_mask |= 1ULL << (c * H1);
  }
  board_mask = bottom_mask * ((1ULL << HEIGHT) - 1);
  tt_keys = calloc(TT_SIZE, sizeof *tt_keys);
  tt_vals = calloc(TT_SIZE, 1);
  seen_cap = 1 << 16; seen = malloc(seen_cap * sizeof *seen);
  if (argc > 3) {
    /* Entries already worked out by an earlier run: reused, and printed again. */
    FILE *known = fopen(argv[3], "r");
    unsigned long long k; int m;
    while (known && fscanf(known, "%llu %d", &k, &m) == 2) {
      if (seen_n == seen_cap) seen = realloc(seen, (seen_cap *= 2) * sizeof *seen);
      seen[seen_n++] = (Entry){(bb)k, m};
      printf("%llu %d\n", k, m);
    }
    if (known) fclose(known);
  }

  if (strcmp(argv[1], "defend") == 0) {
    /* ./book defend 444 : how far away the loss is after each move. */
    Position P = {0, 0, 0};
    for (const char *m = argv[2]; *m; m++) play_col(&P, *m - '1');
    clock_t t = clock();
    for (int c = 0; c < WIDTH; c++) {
      if (!can_play(&P, c) || is_winning_move(&P, c)) continue;
      Position child = P;
      play_col(&child, c);
      printf("column %d: opponent wins in %d moves (%.2fs)\n", c + 1, moves_to_win(&child, DEFENCE_CAP),
             (double)(clock() - t) / CLOCKS_PER_SEC);
    }
    return 0;
  }
  if (strcmp(argv[1], "solve") == 0) {
    /* ./book solve 4453 : weak value and time for the position after these moves (1-7). */
    Position P = {0, 0, 0};
    for (const char *m = argv[2]; *m; m++) play_col(&P, *m - '1');
    clock_t t = clock();
    int v = solve_weak(&P);
    printf("%s: %d in %.2fs, %llu nodes\n", argv[2], v, (double)(clock() - t) / CLOCKS_PER_SEC, nodes);
    return 0;
  }

  Position *frontier = malloc(sizeof(Position)), *next;
  size_t count = 1;
  frontier[0] = (Position){0, 0, 0};
  time_t start = time(NULL);
  for (int ply = 0; ply < plies; ply++) {
    int computer_turn = (ply % 2 == 0) == computer_first;
    next = malloc(count * WIDTH * sizeof(Position));
    size_t n = 0;
    for (size_t i = 0; i < count; i++) {
      Position *P = &frontier[i];
      if (computer_turn) {
        bb k = key(P), mk = mirror(P->cur) + mirror(P->mask);
        int flipped = mk < k;
        bb ck = flipped ? mk : k;
        int at = seen_find(ck), move;
        if (at >= 0) move = flipped ? WIDTH - 1 - seen[at].move : seen[at].move;
        else {
          int expected;
          move = theory(P, &expected);
          if (move < 0) move = best_move(P, expected);
          if (seen_n == seen_cap) seen = realloc(seen, (seen_cap *= 2) * sizeof *seen);
          seen[seen_n++] = (Entry){ck, flipped ? WIDTH - 1 - move : move};
          printf("%llu %d\n", (unsigned long long)ck, flipped ? WIDTH - 1 - move : move);
          fflush(stdout);
          fprintf(stderr, "  ply %d entry %zu: column %d, %lds\n", ply, seen_n, move + 1, (long)(time(NULL) - start));
        }
        if (is_winning_move(P, move)) continue;
        Position P2 = *P;
        play_col(&P2, move);
        next[n++] = P2;
      } else {
        for (int c = 0; c < WIDTH; c++) {
          if (!can_play(P, c) || is_winning_move(P, c)) continue;
          Position P2 = *P;
          play_col(&P2, c);
          int dup = 0;
          for (size_t j = 0; j < n && !dup; j++) dup = next[j].cur == P2.cur && next[j].mask == P2.mask;
          if (!dup) next[n++] = P2;
        }
      }
    }
    free(frontier);
    frontier = next; count = n;
    fprintf(stderr, "ply %d done: %zu positions next, %zu book entries, %llu nodes, %lds\n", ply, count, seen_n,
            nodes, (long)(time(NULL) - start));
  }
  return 0;
}
