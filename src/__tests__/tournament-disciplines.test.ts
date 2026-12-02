import { describe, it, expect } from 'vitest';

interface DisciplineValidation {
  key: string;
  name: string;
  is_system: boolean;
}

function canDeleteDiscipline(d: DisciplineValidation): boolean {
  if (d.is_system || d.key === 'cs2' || d.key === 'dota2') {
    return false;
  }
  return true;
}

function sanitizeDisciplineKey(rawKey: string): string {
  return rawKey.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function isReservedSystemKey(key: string): boolean {
  return key === 'cs2' || key === 'dota2';
}

describe('Tournament Disciplines Validation Rules', () => {
  it('should block deletion of system disciplines (CS2 and Dota 2)', () => {
    expect(canDeleteDiscipline({ key: 'cs2', name: 'Counter-Strike 2', is_system: true })).toBe(false);
    expect(canDeleteDiscipline({ key: 'dota2', name: 'Dota 2', is_system: true })).toBe(false);
    expect(canDeleteDiscipline({ key: 'cs2', name: 'CS2 Custom Name', is_system: false })).toBe(false);
    expect(canDeleteDiscipline({ key: 'dota2', name: 'Dota 2 Custom Name', is_system: false })).toBe(false);
  });

  it('should allow deletion of custom disciplines', () => {
    expect(canDeleteDiscipline({ key: 'fifa', name: 'EA FC / FIFA', is_system: false })).toBe(true);
    expect(canDeleteDiscipline({ key: 'ufc', name: 'UFC', is_system: false })).toBe(true);
    expect(canDeleteDiscipline({ key: 'valorant', name: 'Valorant', is_system: false })).toBe(true);
  });

  it('should identify reserved system keys', () => {
    expect(isReservedSystemKey('cs2')).toBe(true);
    expect(isReservedSystemKey('dota2')).toBe(true);
    expect(isReservedSystemKey('valorant')).toBe(false);
    expect(isReservedSystemKey('fifa')).toBe(false);
  });

  it('should sanitize discipline keys properly', () => {
    expect(sanitizeDisciplineKey('  VALORANT  ')).toBe('valorant');
    expect(sanitizeDisciplineKey('Mortal Kombat 1!')).toBe('mortalkombat1');
    expect(sanitizeDisciplineKey('apex-legends_2')).toBe('apex-legends_2');
  });

  it('should isolate CS2 map pool from Dota 2 and console games', () => {
    function resolveMapPool(discipline: string, type: string, rawMapPool: string[] = []): string[] {
      const disc = (discipline || 'cs2').toLowerCase();
      const isCS2 = disc === 'cs2' || disc === 'csgo';
      if (!isCS2) return [];
      if (rawMapPool.length > 0) return rawMapPool;
      if (type === '1vs1') return ['aim_redline', 'aim_map'];
      return ['de_mirage', 'de_dust2'];
    }

    // Dota 2 should NEVER return CS2 maps
    expect(resolveMapPool('dota2', '1vs1')).toEqual([]);
    expect(resolveMapPool('dota', '5vs5')).toEqual([]);

    // Console disciplines should NEVER return CS2 maps
    expect(resolveMapPool('fifa', '1vs1')).toEqual([]);
    expect(resolveMapPool('ufc', '1vs1')).toEqual([]);

    // CS2 should properly return maps
    expect(resolveMapPool('cs2', '1vs1')).toEqual(['aim_redline', 'aim_map']);
    expect(resolveMapPool('cs2', '5vs5')).toEqual(['de_mirage', 'de_dust2']);
  });

  it('should validate team discipline compatibility for tournament registration', () => {
    function validateTeamRegistration(tourneyDiscipline: string, teamDiscipline: string): { valid: boolean; error?: string } {
      const td = (tourneyDiscipline || 'cs2').toLowerCase();
      const tm = (teamDiscipline || 'cs2').toLowerCase();
      if (td !== tm) {
        const tourneyName = td === 'dota2' ? 'Dota 2' : 'CS2';
        const teamName = tm === 'dota2' ? 'Dota 2' : 'CS2';
        return {
          valid: false,
          error: `Команда для дисциплины ${teamName} не может участвовать в турнире по ${tourneyName}. Выберите команду по ${tourneyName}.`,
        };
      }
      return { valid: true };
    }

    expect(validateTeamRegistration('cs2', 'cs2').valid).toBe(true);
    expect(validateTeamRegistration('dota2', 'dota2').valid).toBe(true);
    expect(validateTeamRegistration('cs2', 'dota2').valid).toBe(false);
    expect(validateTeamRegistration('cs2', 'dota2').error).toContain('Команда для дисциплины Dota 2 не может участвовать в турнире по CS2');
    expect(validateTeamRegistration('dota2', 'cs2').valid).toBe(false);
    expect(validateTeamRegistration('dota2', 'cs2').error).toContain('Команда для дисциплины CS2 не может участвовать в турнире по Dota 2');
  });

  it('should compute team rating based on discipline (ELO for CS2, MMR for Dota 2)', () => {
    function calculateTeamRating(
      discipline: string,
      members: { faceitElo?: number; dotaMmr?: number }[]
    ): { avg: number; label: string } {
      const disc = (discipline || 'cs2').toLowerCase();
      const isDota = disc === 'dota2';
      const ratings = members.map((m) => (isDota ? m.dotaMmr || 1000 : m.faceitElo || 1000));
      const avg = ratings.length > 0 ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length) : 1000;
      return { avg, label: isDota ? 'MMR' : 'ELO' };
    }

    const members = [
      { faceitElo: 2200, dotaMmr: 4500 },
      { faceitElo: 1800, dotaMmr: 5500 },
    ];

    const cs2Rating = calculateTeamRating('cs2', members);
    expect(cs2Rating.avg).toBe(2000);
    expect(cs2Rating.label).toBe('ELO');

    const dotaRating = calculateTeamRating('dota2', members);
    expect(dotaRating.avg).toBe(5000);
    expect(dotaRating.label).toBe('MMR');
  });
});


