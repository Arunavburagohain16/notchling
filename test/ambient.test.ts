import { describe, expect, it } from 'vitest';
import { baseState, callLink, hourLabel, musicCard } from '../server/ambient';

describe('ambient', () => {
  const calm = { away: false, lowBattery: false, hot: false, focus: false, music: '' };
  it('picks the resting mood: away > battery > hot > focus > music > idle', () => {
    expect(baseState(calm)).toBe('idle');
    expect(baseState({ ...calm, music: 'x' })).toBe('bop');
    expect(baseState({ ...calm, music: 'x', focus: true })).toBe('typing');
    expect(baseState({ ...calm, focus: true, hot: true })).toBe('hot');
    expect(baseState({ ...calm, hot: true, lowBattery: true })).toBe('worried');
    expect(baseState({ ...calm, lowBattery: true, away: true })).toBe('sit');
  });
  it('labels hours', () => {
    expect([0, 1, 11, 12, 13].map(hourLabel)).toEqual(['12am', '1am', '11am', '12pm', '1pm']);
  });
});

describe('callLink', () => {
  it('finds the call link in a calendar event, and nothing else', () => {
    expect(callLink(undefined, 'Room 4', 'Join: https://us02web.zoom.us/j/123?pwd=x thanks')).toBe('https://us02web.zoom.us/j/123?pwd=x');
    expect(callLink('https://meet.google.com/abc-defg-hij')).toBe('https://meet.google.com/abc-defg-hij');
    expect(callLink('https://evil.example/zoom.us/j/1', 'http://zoom.us/j/1')).toBeUndefined();
  });
});

describe('musicCard', () => {
  it('shows the song while playing or paused, nothing when the player is empty', () => {
    expect(musicCard({ app: 'Spotify', name: 'Midnight City', artist: 'M83', playing: true }))
      .toEqual({ id: 'music', kind: 'music', title: 'Midnight City', note: 'M83', playing: true, url: 'Spotify' });
    expect(musicCard({ app: 'Music', name: 'Song', artist: 'Band', playing: false })?.playing).toBe(false);
    expect(musicCard(null)).toBeNull();
  });
});
