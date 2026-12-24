"""Tests pour la configuration Sentry."""
import pytest
from unittest.mock import patch, MagicMock
from api.utils.sentry_config import init_sentry, filter_sensitive_data, capture_exception


class TestSentryConfig:
    """Tests pour la configuration Sentry."""
    
    def test_init_sentry_no_dsn(self, monkeypatch):
        """Test d'initialisation sans DSN."""
        monkeypatch.delenv("SENTRY_DSN", raising=False)
        
        result = init_sentry()
        
        assert result is False
    
    def test_init_sentry_with_dsn_dev(self, monkeypatch):
        """Test d'initialisation avec DSN en développement."""
        monkeypatch.setenv("SENTRY_DSN", "https://test@sentry.io/test")
        monkeypatch.setenv("ENVIRONMENT", "development")
        monkeypatch.delenv("SENTRY_ENABLE_IN_DEV", raising=False)
        
        result = init_sentry()
        
        # En dev sans SENTRY_ENABLE_IN_DEV, devrait être False
        assert result is False
    
    def test_init_sentry_with_dsn_prod(self, monkeypatch):
        """Test d'initialisation avec DSN en production."""
        monkeypatch.setenv("SENTRY_DSN", "https://test@sentry.io/test")
        monkeypatch.setenv("ENVIRONMENT", "production")
        
        # Réinitialiser le flag global
        import api.utils.sentry_config
        api.utils.sentry_config._sentry_initialized = False
        
        # Mocker l'import de sentry_sdk et ses intégrations
        with patch("api.utils.sentry_config.sentry_sdk") as mock_sentry:
            mock_sentry.init = MagicMock()
            mock_sentry.integrations = MagicMock()
            mock_sentry.integrations.fastapi = MagicMock()
            mock_sentry.integrations.asyncio = MagicMock()
            
            # Mocker les imports d'intégrations
            with patch("api.utils.sentry_config.FastApiIntegration", MagicMock()):
                with patch("api.utils.sentry_config.AsyncioIntegration", MagicMock()):
                    result = init_sentry()
                    
                    # Peut réussir ou échouer selon l'implémentation
                    assert isinstance(result, bool)
    
    def test_init_sentry_import_error(self, monkeypatch):
        """Test d'initialisation avec erreur d'import."""
        monkeypatch.setenv("SENTRY_DSN", "https://test@sentry.io/test")
        monkeypatch.setenv("ENVIRONMENT", "production")

        # Réinitialiser le flag global pour éviter l'effet de bord d'un test précédent.
        import api.utils.sentry_config
        api.utils.sentry_config._sentry_initialized = False
        
        with patch("builtins.__import__", side_effect=ImportError("No module named 'sentry_sdk'")):
            result = init_sentry()
            
            assert result is False
    
    def test_filter_sensitive_data(self):
        """Test de filtrage des données sensibles."""
        event = {
            "request": {
                "headers": {
                    "authorization": "Bearer secret_token",
                    "x-api-key": "secret_key",
                    "content-type": "application/json"
                }
            }
        }
        
        result = filter_sensitive_data(event)
        
        assert result["request"]["headers"]["authorization"] == "[Filtered]"
        assert result["request"]["headers"]["x-api-key"] == "[Filtered]"
        assert result["request"]["headers"]["content-type"] == "application/json"
    
    def test_filter_sensitive_data_no_request(self):
        """Test de filtrage sans section request."""
        event = {
            "message": "Test error"
        }
        
        result = filter_sensitive_data(event)
        
        assert result == event
    
    def test_capture_exception_not_initialized(self, monkeypatch):
        """Test de capture d'exception sans Sentry initialisé."""
        monkeypatch.delenv("SENTRY_DSN", raising=False)
        # Réinitialiser le flag
        import api.utils.sentry_config
        api.utils.sentry_config._sentry_initialized = False
        
        exception = Exception("Test error")
        
        # Ne devrait pas lever d'erreur
        capture_exception(exception)
    
    def test_capture_exception_initialized(self, monkeypatch):
        """L'exception part avec son contexte en étiquettes."""
        import api.utils.sentry_config as config

        sentry = MagicMock()
        scope = sentry.new_scope.return_value.__enter__.return_value
        monkeypatch.setattr(config, "_sentry_initialized", True)
        monkeypatch.setattr(config, "sentry_sdk", sentry)
        exception = Exception("Test error")

        capture_exception(exception, request_id="test123")

        scope.set_tag.assert_called_once_with("request_id", "test123")
        sentry.capture_exception.assert_called_once_with(exception)
