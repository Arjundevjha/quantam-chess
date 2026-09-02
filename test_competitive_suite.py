import unittest
from app import app, TIME_CONTROLS, get_rank_tier, get_dynamic_k_factor, games

class CompetitiveOnlineChessTests(unittest.TestCase):
    def setUp(self):
        self.app = app.test_client()
        self.app.testing = True
        self.auth_white = {'Authorization': 'Bearer white-test-token'}
        self.auth_black = {'Authorization': 'Bearer black-test-token'}

    def test_rank_tiers(self):
        self.assertEqual(get_rank_tier(1900)['name'], "Singularity")
        self.assertEqual(get_rank_tier(1650)['name'], "Quantum Master")
        self.assertEqual(get_rank_tier(1450)['name'], "Interference")
        self.assertEqual(get_rank_tier(1250)['name'], "Entangled")
        self.assertEqual(get_rank_tier(1050)['name'], "Superposition")
        self.assertEqual(get_rank_tier(850)['name'], "Classical State")

    def test_dynamic_k_factor(self):
        self.assertEqual(get_dynamic_k_factor(5, 1200), 40)
        self.assertEqual(get_dynamic_k_factor(25, 1750), 16)
        self.assertEqual(get_dynamic_k_factor(25, 1300), 24)

    def test_leaderboard_api(self):
        res = self.app.get('/api/leaderboard')
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn('leaderboard', data)
        self.assertGreater(len(data['leaderboard']), 0)
        top = data['leaderboard'][0]
        self.assertEqual(top['rank'], 1)
        self.assertIn('tier', top)
        self.assertIn('win_rate', top)

    def test_profile_api(self):
        res = self.app.get('/api/profile', headers=self.auth_white)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertIn('profile', data)
        p = data['profile']
        self.assertIn('tier', p)
        self.assertIn('peak_elo', p)

    def test_room_with_time_control_and_clocks(self):
        res = self.app.post('/api/online/create', headers=self.auth_white, json={'color': 'white', 'time_control': 'blitz_3_2'})
        self.assertEqual(res.status_code, 200)
        room_data = res.get_json()
        gid = room_data['game_id']

        headers = {'X-Game-ID': gid, **self.auth_white}
        st_res = self.app.get('/api/state', headers=headers)
        state = st_res.get_json()
        self.assertIn('clocks', state)
        clocks = state['clocks']
        self.assertEqual(clocks['control'], 'blitz_3_2')
        self.assertEqual(clocks['white'], 180)
        self.assertEqual(clocks['black'], 180)
        self.assertEqual(clocks['increment'], 2)
        self.assertFalse(clocks['active'])

    def test_chat_transmission(self):
        res = self.app.post('/api/online/create', headers=self.auth_white, json={'color': 'white'})
        gid = res.get_json()['game_id']
        headers = {'X-Game-ID': gid, **self.auth_white}

        c_res = self.app.post('/api/online/chat', headers=headers, json={'text': 'Good luck!'})
        self.assertEqual(c_res.status_code, 200)
        
        r_res = self.app.get('/api/online/chat', headers=headers)
        chat = r_res.get_json()['chat']
        self.assertEqual(len(chat), 1)
        self.assertEqual(chat[0]['text'], 'Good luck!')

    def test_resignation(self):
        res = self.app.post('/api/online/create', headers=self.auth_white, json={'color': 'white'})
        gid = res.get_json()['game_id']
        # Black joins
        self.app.post('/api/online/join', headers=self.auth_black, json={'room_code': gid})

        headers_w = {'X-Game-ID': gid, **self.auth_white}
        resign_res = self.app.post('/api/online/resign', headers=headers_w)
        self.assertEqual(resign_res.status_code, 200)
        data = resign_res.get_json()
        self.assertEqual(data['winner'], 'black')
        self.assertIn('Resignation', data['win_reason'])

    def test_draw_lifecycle(self):
        res = self.app.post('/api/online/create', headers=self.auth_white, json={'color': 'white'})
        gid = res.get_json()['game_id']
        self.app.post('/api/online/join', headers=self.auth_black, json={'room_code': gid})

        headers_w = {'X-Game-ID': gid, **self.auth_white}
        headers_b = {'X-Game-ID': gid, **self.auth_black}

        # White offers draw
        d_res = self.app.post('/api/online/draw', headers=headers_w, json={'action': 'offer'})
        self.assertEqual(d_res.status_code, 200)
        self.assertEqual(d_res.get_json()['draw_offer'], 'white')

        # Black accepts draw
        d_res2 = self.app.post('/api/online/draw', headers=headers_b, json={'action': 'accept'})
        self.assertEqual(d_res2.status_code, 200)
        self.assertTrue(d_res2.get_json()['is_stalemate'])

    def test_rematch_lifecycle(self):
        res = self.app.post('/api/online/create', headers=self.auth_white, json={'color': 'white'})
        gid = res.get_json()['game_id']
        self.app.post('/api/online/join', headers=self.auth_black, json={'room_code': gid})

        headers_w = {'X-Game-ID': gid, **self.auth_white}
        headers_b = {'X-Game-ID': gid, **self.auth_black}

        # White offers rematch
        rem_res = self.app.post('/api/online/rematch', headers=headers_w, json={'action': 'offer'})
        self.assertEqual(rem_res.status_code, 200)
        self.assertEqual(rem_res.get_json()['rematch_offer'], 'white')

        # Black accepts rematch -> swaps colors & resets
        rem_res2 = self.app.post('/api/online/rematch', headers=headers_b, json={'action': 'accept'})
        self.assertEqual(rem_res2.status_code, 200)
        data = rem_res2.get_json()
        self.assertIsNone(data['rematch_offer'])
        self.assertEqual(data['turn'], 'white')

if __name__ == '__main__':
    unittest.main()
