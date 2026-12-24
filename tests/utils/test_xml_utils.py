"""Tests pour les utilitaires XML partagés."""
import pytest
import xml.etree.ElementTree as ET
from utils.xml_utils import (
    clean_xml_text,
    indent_xml_element,
    describe_xml_error,
    create_xml_document,
    parse_xml_element
)


class TestCleanXmlText:
    """Tests pour clean_xml_text()."""

    def test_markup_and_entities_are_left_to_elementtree(self):
        """Balisage et entités restent tels quels : ElementTree les échappe à l'écriture."""
        text = "Test & <test> déjà &amp; écrit"
        root = ET.Element("root")
        root.text = clean_xml_text(text)

        assert root.text == text
        assert ET.tostring(root, encoding="unicode") == (
            "<root>Test &amp; &lt;test&gt; déjà &amp;amp; écrit</root>"
        )

    def test_empty_text(self):
        """Test avec une chaîne vide."""
        assert clean_xml_text("") == ""
        assert clean_xml_text(None) == ""

    def test_control_characters_are_removed(self):
        """Caractères de contrôle supprimés, sauf tabulation et fins de ligne."""
        assert clean_xml_text("Test\x00\x01\x02\x0B\x0C\x1F content") == "Test content"
        assert clean_xml_text("Test\t\n\r content") == "Test\t\n\r content"


class TestIndentXmlElement:
    """Tests pour indent_xml_element()."""
    
    def test_indent_simple_element(self):
        """Test l'indentation d'un élément simple."""
        root = ET.Element("root")
        root.text = "content"
        indent_xml_element(root)
        
        # Vérifier que l'élément a été modifié
        assert root.text is not None
    
    def test_indent_nested_elements(self):
        """Test l'indentation d'éléments imbriqués."""
        root = ET.Element("root")
        child1 = ET.SubElement(root, "child1")
        child2 = ET.SubElement(root, "child2")
        grandchild = ET.SubElement(child1, "grandchild")
        
        indent_xml_element(root)
        
        # Vérifier que tous les éléments ont été indentés
        assert root.text is not None
        assert child1.tail is not None
        assert child2.tail is not None
        assert grandchild.tail is not None
    
    def test_indent_preserves_content(self):
        """Test que l'indentation préserve le contenu."""
        root = ET.Element("root")
        root.text = "original content"
        child = ET.SubElement(root, "child")
        child.text = "child content"
        
        indent_xml_element(root)
        
        # Le contenu original doit être préservé (mais peut être modifié pour l'indentation)
        assert "original" in root.text or "original" in (root.text or "")
        assert "child" in child.text or "child" in (child.text or "")


class TestDescribeXmlError:
    """Tests pour describe_xml_error()."""

    @pytest.mark.parametrize(
        "xml_str",
        ["<root><child>content</child></root>", '<?xml version="1.0" encoding="UTF-8"?><root>content</root>'],
        ids=["sans déclaration", "avec déclaration"],
    )
    def test_valid_xml_has_no_error(self, xml_str):
        """Un XML valide ne décrit aucune erreur."""
        assert describe_xml_error(xml_str) is None

    def test_error_is_located_whatever_the_line_breaks(self):
        """L'analyseur compte les trois fins de ligne ; la ligne citée est bien la sienne."""
        error = describe_xml_error("<root>\r<a>un</a>\r\n<b>deux</a>\n</root>")

        assert (error["line"], error["error_line"]) == (3, "<b>deux</a>")
        assert error["problematic_char"] == "<b>deux</a>"

    @pytest.mark.parametrize("xml_str", ["", "<root><child>content<invalid"], ids=["vide", "coupé"])
    def test_truncated_document_is_an_error(self, xml_str):
        """Un document vide ou coupé est refusé, pas seulement un document mal imbriqué."""
        assert describe_xml_error(xml_str)["raw_xml_preview"] == xml_str


class TestCreateXmlDocument:
    """Tests pour create_xml_document()."""
    
    def test_create_simple_document(self):
        """Test la création d'un document XML simple."""
        root = ET.Element("root")
        root.text = "content"
        
        result = create_xml_document(root)
        
        assert result.startswith('<?xml version="1.0" encoding="UTF-8"?>')
        assert "<root>" in result
        assert "content" in result
    
    def test_create_nested_document(self):
        """Test la création d'un document XML avec éléments imbriqués."""
        root = ET.Element("root")
        child = ET.SubElement(root, "child")
        child.text = "child content"
        
        result = create_xml_document(root)
        
        assert result.startswith('<?xml version="1.0" encoding="UTF-8"?>')
        assert "<root>" in result
        assert "<child>" in result
        assert "child content" in result
    
    def test_create_document_is_valid_xml(self):
        """Test que le document créé est un XML valide."""
        root = ET.Element("root")
        child = ET.SubElement(root, "child")
        child.text = "content"
        
        result = create_xml_document(root)
        
        # Parser le résultat pour vérifier qu'il est valide
        xml_content = result.split('?>', 1)[-1].strip()
        parsed = ET.fromstring(xml_content)
        assert parsed.tag == "root"
        assert len(parsed) == 1
        assert parsed[0].tag == "child"


class TestParseXmlElement:
    """Tests pour parse_xml_element()."""
    
    def test_parse_valid_xml(self):
        """Test le parsing d'un XML valide."""
        xml_str = "<root><child>content</child></root>"
        result = parse_xml_element(xml_str)
        
        assert result is not None
        assert result.tag == "root"
        assert len(result) == 1
        assert result[0].tag == "child"
    
    def test_parse_xml_with_declaration(self):
        """Test le parsing avec déclaration XML."""
        xml_str = '<?xml version="1.0" encoding="UTF-8"?><root>content</root>'
        result = parse_xml_element(xml_str)
        
        assert result is not None
        assert result.tag == "root"
    
    def test_parse_invalid_xml(self):
        """Test le parsing d'un XML invalide."""
        xml_str = "<root><child>content</root>"  # Balise non fermée
        result = parse_xml_element(xml_str)
        
        assert result is None
    
    def test_parse_empty_string(self):
        """Test avec une chaîne vide."""
        assert parse_xml_element("") is None
        assert parse_xml_element(None) is None
