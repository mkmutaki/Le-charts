// The 100-day calendar: one album per weekday, no artist twice.
//
// Every full week opens on Monday and closes on Friday with a blockbuster, an
// album most people would recognize, from any year. Fan favorites fill the days
// between, and some weeks get a third blockbuster on Wednesday. Every album in
// a week comes from a different genre.
//
// Picked by hand. To swap an album, edit it here and run fetch-albums.mjs.
export const START = '2026-12-28';

const big = (title, artist, genre) => ({ title, artist, genre, blockbuster: true });
const fan = (title, artist, genre) => ({ title, artist, genre, blockbuster: false });

const WEEKS = [
  [
    big('Thriller', 'Michael Jackson', 'Pop'),
    fan('The Great Divide', 'Noah Kahan', 'Rock'),
    fan('The Art of Loving', 'Olivia Dean', 'R&B'),
    fan('TYLA', 'Tyla', 'Afrobeats'),
    big('DeBÍ TiRAR MáS FOToS', 'Bad Bunny', 'Latin'),
  ],
  [
    big('Rumours', 'Fleetwood Mac', 'Rock'),
    fan('MUTT', 'Leon Thomas', 'R&B'),
    fan('ARIRANG', 'BTS', 'K-Pop'),
    fan('BRAT', 'Charli xcx', 'Electronic'),
    big('The Life of a Showgirl', 'Taylor Swift', 'Pop'),
  ],
  [
    big('21', 'Adele', 'Pop'),
    fan('CHROMAKOPIA', 'Tyler, The Creator', 'Hip-Hop'),
    fan('MAÑANA SERÁ BONITO', 'KAROL G', 'Latin'),
    fan('Unreal Unearth', 'Hozier', 'Rock'),
    big('SOS', 'SZA', 'R&B'),
  ],
  [
    big('Nevermind', 'Nirvana', 'Rock'),
    fan('Dandelion', 'Ella Langley', 'Country'),
    big('Purple Rain', 'Prince', 'R&B'),
    fan('Love, Damini', 'Burna Boy', 'Afrobeats'),
    big("Short n' Sweet", 'Sabrina Carpenter', 'Pop'),
  ],
  [
    big('Abbey Road', 'The Beatles', 'Rock'),
    fan('Gemini Rights', 'Steve Lacy', 'R&B'),
    fan('BORN PINK', 'BLACKPINK', 'K-Pop'),
    fan('the record', 'boygenius', 'Indie'),
    big('GNX', 'Kendrick Lamar', 'Hip-Hop'),
  ],
  [
    big('The Eminem Show', 'Eminem', 'Hip-Hop'),
    fan('Zach Bryan', 'Zach Bryan', 'Country'),
    fan('Bewitched', 'Laufey', 'Indie'),
    fan('LUX', 'ROSALÍA', 'Latin'),
    big('HIT ME HARD AND SOFT', 'Billie Eilish', 'Pop'),
  ],
  [
    big('Confessions', 'USHER', 'R&B'),
    fan('Submarine', 'The Marías', 'Indie'),
    big('Whitney Houston', 'Whitney Houston', 'Pop'),
    fan('Born in the Wild', 'Tems', 'Afrobeats'),
    big('COWBOY CARTER', 'Beyoncé', 'Country'),
  ],
  [
    big('The Dark Side of the Moon', 'Pink Floyd', 'Rock'),
    fan('OCTANE', 'Don Toliver', 'Hip-Hop'),
    fan('CRASH', 'Kehlani', 'R&B'),
    fan('The Secret of Us', 'Gracie Abrams', 'Indie'),
    big('KPop Demon Hunters', 'KPop Demon Hunters Cast', 'K-Pop'),
  ],
  [
    big('Back to Black', 'Amy Winehouse', 'R&B'),
    fan('GÉNESIS', 'Peso Pluma', 'Latin'),
    fan('TIMELESS', 'KAYTRANADA', 'Electronic'),
    fan('KARMA', 'Stray Kids', 'K-Pop'),
    big("I'm the Problem", 'Morgan Wallen', 'Country'),
  ],
  [
    big('Back In Black', 'AC/DC', 'Rock'),
    fan("Did you know that there's a tunnel under Ocean Blvd", 'Lana Del Rey', 'Indie'),
    big('The Miseducation of Lauryn Hill', 'Lauryn Hill', 'R&B'),
    fan('HEIS', 'Rema', 'Afrobeats'),
    big("Harry's House", 'Harry Styles', 'Pop'),
  ],
  [
    big('Hotel California', 'Eagles', 'Rock'),
    fan('UTOPIA', 'Travis Scott', 'Hip-Hop'),
    fan('Armageddon', 'aespa', 'K-Pop'),
    fan('Charm', 'Clairo', 'Indie'),
    big('eternal sunshine', 'Ariana Grande', 'Pop'),
  ],
  [
    big('Come On Over', 'Shania Twain', 'Country'),
    fan('Even In Arcadia', 'Sleep Token', 'Rock'),
    fan('The Year I Turned 21', 'Ayra Starr', 'Afrobeats'),
    fan('Actual Life 3', 'Fred again..', 'Electronic'),
    big('ICEMAN', 'Drake', 'Hip-Hop'),
  ],
  [
    big('Discovery', 'Daft Punk', 'Electronic'),
    fan('The Land Is Inhospitable and So Are We', 'Mitski', 'Indie'),
    big('Jagged Little Pill', 'Alanis Morissette', 'Rock'),
    fan('Cosa Nuestra', 'Rauw Alejandro', 'Latin'),
    big('Hurry Up Tomorrow', 'The Weeknd', 'R&B'),
  ],
  [
    big('Hybrid Theory', 'Linkin Park', 'Rock'),
    fan('Morayo', 'Wizkid', 'Afrobeats'),
    fan('Cloud 9', 'Megan Moroney', 'Country'),
    fan('111XPANTIA', 'Fuerza Regida', 'Latin'),
    big('you seem pretty sad for a girl so in love', 'Olivia Rodrigo', 'Pop'),
  ],
  // The 100 days end on a Tuesday.
  [
    big('A Night At the Opera', 'Queen', 'Rock'),
    fan('The Rise and Fall of a Midwest Princess', 'Chappell Roan', 'Pop'),
  ],
];

const addDays = (date, days) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export const LINEUP = WEEKS.flatMap((week, w) =>
  week.map((album, d) => ({ ...album, date: addDays(START, w * 7 + d) }))
);
