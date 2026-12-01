# MIRAI Brick Breaker

A single-player browser game where a **Paddle** keeps a **Ball** in play by bouncing it into a grid of **Bricks**, across a fixed set of hand-crafted **Levels**.

## Language

**Paddle**:
The player-controlled bar at the bottom of the **Field** that keeps the **Ball** in play.
_Avoid_: Bat, racquet, ship

**Ball**:
The projectile bounced between the **Paddle** and the **Bricks**. It must not fall off the bottom of the **Field**.
_Avoid_: Puck, orb

**Brick**:
A tile in a **Level**'s grid. A **Brick** has a toughness: it shatters after a certain number of hits from the **Ball**.
_Avoid_: Block, tile, wall

**Tough brick**:
A **Brick** that takes more than one hit. Visually distinguished by a darker shade.

**Standard brick**:
A **Brick** that shatters in a single hit.

**Level**:
One hand-crafted **Brick** layout the player must clear, in a fixed order. The game has five **Levels**.
_Avoid_: Stage, round, world

**Life**:
One of the player's remaining chances in a **Run**. A **Life** is lost only when the last **Ball** in play falls off the bottom of the **Field** — a single falling **Ball** costs nothing while other **Balls** are still alive. Losing all **Lives** ends the **Run**.
_Avoid_: Soul, heart

**Serve**:
The player launching a **Ball** from the **Paddle**. Only the player can start a **Serve**.
_Avoid_: Launch, kick, shoot

**Power-up**:
A bonus object dropped by a shattering **Brick** that, when caught by the **Paddle**, grants an **Effect**.
_Avoid_: Bonus, item, pickup

**Effect**:
An in-game state produced by a **Power-up**. Some **Effects** (wide paddle, slow ball) are timed; **Multi-ball** is instant.

**Multi-ball**:
The instant **Effect** that splits the **Ball** in play into a **Fan** of three **Balls**.

**Fan**:
The three **Balls** launched together at spread angles by a **Multi-ball**.

**Run**:
One complete playthrough, from start to **Game over** or **Victory**. A **Run** accumulates a score.

**Best score**:
The highest-scoring **Run** to date. Shown on the title screen, the HUD, and end screens.

**Interstitial**:
The brief transition screen between **Levels**, after which the next **Level** begins.

**Field**:
The playable rectangle containing the **Bricks**, **Balls**, **Paddle**, and **Power-ups**.
_Avoid_: Court, arena, screen

**State**:
One of the game's fixed modes: title, serving, playing, paused, interstitial, game over, victory.
_Avoid_: Mode, phase

### Levels

**First Contact**:
Level one. Eight full rows of **Standard bricks**, one colour per row.

**The Wedge**:
Level two. A pyramid of **Bricks** (4 wide at the top, growing to 12 at the bottom), with 2-hit **Tough bricks** in the middle of the bottom row.

**Checker**:
Level three. Eight full rows in a checkerboard of **Standard bricks** and 2-hit **Tough bricks**.

**The Keep**:
Level four. Eight full rows: a 2-hit **Tough brick** border framing standard bricks, with a 3×3 core of 3-hit **Tough bricks** dead-centre.

**Gauntlet**:
Level five. Ten full rows: the top two rows 3-hit, the next four 2-hit, the bottom four standard.
