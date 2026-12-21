"""Gateway self-service: session ownership, subscription checks and key lifecycle."""
from __future__ import annotations
import importlib.util
import sys
import types
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

users = SimpleNamespace(get_user_by_id=AsyncMock(return_value=SimpleNamespace(id='alice')))
links = SimpleNamespace(get_by_user_id=AsyncMock(return_value=SimpleNamespace(kyber_user_id='alice-gateway')))
tier = AsyncMock(return_value=(SimpleNamespace(id='max', enabled=True), SimpleNamespace(id='active-subscription')))
transport = AsyncMock(return_value=(200, {'eligible': True, 'keys': [{'id': 'alice-key', 'suffix': 'test'}]}))
resellers = SimpleNamespace(is_customer=AsyncMock(return_value=False))

async def verified(authorization: str = Header(default=None)):
    if authorization != 'Bearer alice-session':
        raise HTTPException(401, 'Sign in required')
    return SimpleNamespace(id='alice', email='alice@example.test', role='user')

async def admin(authorization: str = Header(default=None)):
    raise HTTPException(403, 'Admin required')

def stub(**kwargs):
    module = types.ModuleType('gateway_test_dependency'); module.__dict__.update(kwargs); return module

def load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).parents[1]/'open_webui/routers'/f'{name}.py')
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

stubs = {
    'open_webui.models.users': stub(Users=users),
    'open_webui.models.kyber_accounts': stub(UserKyberAccounts=links),
    'open_webui.models.reseller_invites': stub(ResellerInvites=resellers),
    'open_webui.utils.auth': stub(get_verified_user=verified, get_admin_user=admin),
    'open_webui.utils.kyber': stub(_internal_request=transport),
    'open_webui.utils.subscription': stub(get_user_tier=tier),
}
with patch.dict(sys.modules, stubs):
    desktop = load('desktop_keys')
    with patch.dict(sys.modules, {'open_webui.routers.desktop_keys': desktop}):
        gateway = load('gateway')
app = FastAPI(); app.include_router(gateway.router, prefix='/api/v1/kyber'); app.include_router(desktop.router, prefix='/api/v1/kyber')
client = TestClient(app); headers = {'Authorization': 'Bearer alice-session'}
path = '/api/v1/kyber/gateway'


class GatewayTests(unittest.TestCase):
    def setUp(self):
        links.get_by_user_id.return_value = SimpleNamespace(kyber_user_id='alice-gateway')
        resellers.is_customer.reset_mock(); resellers.is_customer.return_value = False
        transport.reset_mock(); transport.return_value = (200, {'eligible': True, 'keys': [{'id': 'alice-key'}]})
        tier.return_value = (SimpleNamespace(id='max', enabled=True), SimpleNamespace(id='active-subscription'))

    def test_authentication_required(self):
        for method, url in [('GET', path), ('POST', path+'/keys'), *[('POST', path+'/keys/alice-key/'+action) for action in ['download','revoke','delete']]]:
            self.assertEqual(client.request(method, url, json={}).status_code, 401)
        transport.assert_not_awaited()

    def test_list_uses_session_owner_even_with_forged_query(self):
        response = client.get(path+'?user_id=bob&actorId=bob', headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['subscribed'])
        self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(transport.call_args.args[1:3], ('GET', '/internal/users/alice-gateway/gateway'))

    def test_repeat_download_does_not_create_rotate_or_revoke(self):
        payload = {'key': {'id': 'alice-key', 'installationId': 'same-installation'}, 'token': 'same-test-token'}
        transport.return_value = (200, payload)
        responses = [client.post(path+'/keys/alice-key/download', headers=headers, json={}) for _ in range(3)]
        self.assertTrue(all(r.json() == payload for r in responses))
        self.assertTrue(all(r.headers['cache-control'] == 'no-store' for r in responses))
        for call in transport.call_args_list:
            self.assertEqual(call.args[1:], ('POST', '/internal/users/alice-gateway/gateway/alice-key/download', {'actorId': 'alice'}))

    def test_foreign_key_stays_under_session_owner(self):
        transport.return_value = (404, {'message': '桌面 Key 不存在'})
        for action in ['download', 'revoke', 'delete']:
            response = client.post(path+'/keys/bob-key/'+action+'?userId=bob', headers=headers, json={})
            self.assertEqual(response.status_code, 404)
            self.assertEqual(transport.call_args.args[2], '/internal/users/alice-gateway/gateway/bob-key/'+action)

    def test_subscriber_creates_only_for_session_owner(self):
        transport.return_value = (200, {'key': {'id': 'new-key'}})
        response = client.post(path+'/keys?userId=bob', headers=headers, json={'label':' My Mac '})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['cache-control'], 'no-store')
        self.assertEqual(transport.call_args.args[1:], ('POST', '/internal/users/alice-gateway/gateway', {'label':'My Mac', 'actorId':'alice'}))
        self.assertNotIn('token', response.json())
        for payload in [{'actorId':'bob'}, {'userId':'bob'}, {'concurrentLimit':999}, {'label':'   '}, {'label':'x'*81}]:
            transport.reset_mock()
            self.assertEqual(client.post(path+'/keys', headers=headers, json=payload).status_code,422)
            transport.assert_not_awaited()

    def test_no_subscriber_policy_override_or_admin_access(self):
        for suffix in ['', '/keys/alice-key/policy', '/keys/alice-key/rotate']:
            self.assertIn(client.post(path+suffix, headers=headers, json={}).status_code, [404, 405])
        self.assertEqual(client.post('/api/v1/kyber/admin/users/alice/desktop-keys', headers=headers, json={}).status_code, 403)
        transport.assert_not_awaited()

    def test_unsubscribed_disabled_and_free_users_cannot_download(self):
        for plan, subscription in [(SimpleNamespace(id='max', enabled=True), None), (SimpleNamespace(id='free', enabled=True), SimpleNamespace()), (SimpleNamespace(id='max', enabled=False), SimpleNamespace())]:
            tier.return_value = (plan, subscription)
            state = client.get(path, headers=headers)
            self.assertEqual(state.json()['keys'], [{'id':'alice-key', 'canReveal':False}])
            self.assertFalse(state.json()['subscribed'])
            response = client.post(path+'/keys/alice-key/download', headers=headers, json={})
            self.assertEqual(response.status_code, 403)
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertEqual(client.post(path+'/keys', headers=headers, json={}).status_code,403)
        self.assertTrue(all(call.args[1] == 'GET' for call in transport.call_args_list))

    def test_expired_owner_can_revoke_and_delete_without_subscription(self):
        tier.return_value = (SimpleNamespace(id='free', enabled=True), None)
        transport.return_value = (200, {'ok':True})
        for action in ['revoke', 'delete']:
            response = client.post(path+'/keys/alice-key/'+action+'?actorId=bob', headers=headers, json={})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {'ok':True})
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertEqual(transport.call_args.args[1:], ('POST', '/internal/users/alice-gateway/gateway/alice-key/'+action, {'actorId':'alice'}))

    def test_unlinked_free_user_has_empty_state(self):
        tier.return_value = (None, None)
        links.get_by_user_id.return_value = None
        state = client.get(path, headers=headers)
        self.assertEqual(state.status_code, 200)
        self.assertEqual(state.json()['keys'], [])
        self.assertFalse(state.json()['canCreate'])
        transport.assert_not_awaited()

    def test_no_actor_identity_or_policy_override(self):
        for action in ['download', 'revoke', 'delete']:
            response = client.post(path+'/keys/alice-key/'+action, headers=headers,
                                   json={'actorId': 'bob', 'userId': 'bob', 'concurrentLimit': 100})
            self.assertEqual(response.status_code, 422)
        transport.assert_not_awaited()

    def test_customer_material_uses_account_membership_on_either_host(self):
        payload = {'key': {'id': 'alice-key', 'installationId': 'unchanged'}, 'token': 'same-test-token',
                   'gatewayUrl': 'https://ai.kividas.com/api', 'usageUrl': 'https://chat.kividas.com/'}
        transport.return_value = (200, payload)
        for managed, expected in [(True, 'proxy'), (False, 'chat')]:
            resellers.is_customer.return_value = managed
            for host in ['chat.kividas.com', 'proxy.kividas.com']:
                response = client.post(path+'/keys/alice-key/download?reseller=false',
                                       headers={**headers, 'Host': host}, json={})
                self.assertEqual(response.json(), {**payload, 'usageUrl': f'https://{expected}.kividas.com/'})
                resellers.is_customer.assert_awaited_with('alice')

    def test_free_customer_receives_correct_site_address(self):
        tier.return_value = (SimpleNamespace(id='free', enabled=True), None)
        resellers.is_customer.return_value = True
        self.assertEqual(client.get(path, headers=headers).json()['usageUrl'], 'https://proxy.kividas.com/')

    def test_resource_download_selects_recipient_version_and_cannot_be_overridden(self):
        import tempfile
        self.assertIn('kividas-gateway-setup-v1.3.zip', gateway.RESOURCE_FILES)
        self.assertIn('kividas-gateway-setup-v1.2.zip', gateway.RESOURCE_FILES)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); (root/'gateway'/'reseller').mkdir(parents=True)
            for name in gateway.RESOURCE_FILES:
                (root/'gateway'/name).write_bytes(b'ordinary material')
                (root/'gateway'/'reseller'/name).write_bytes(b'proxy material')
            with patch.dict(sys.modules, {'open_webui.env': stub(FRONTEND_BUILD_DIR=root)}):
                for managed, expected in [(True, b'proxy material'), (False, b'ordinary material')]:
                    resellers.is_customer.return_value = managed
                    for name in gateway.RESOURCE_FILES:
                        response = client.get(path+'/resources/'+name+'?reseller=false', headers=headers)
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(response.content, expected)
                        if name.startswith('kividas-gateway-setup-'):
                            self.assertIn('kividas-gateway-setup-v1.3.zip', response.headers['content-disposition'])
                        self.assertIn('no-store', response.headers['cache-control'])
                self.assertEqual(client.get(path+'/resources/claude-desktop-macos.pdf').status_code, 401)
                self.assertEqual(client.get(path+'/resources/unknown.pdf', headers=headers).status_code, 404)


if __name__ == '__main__': unittest.main()
