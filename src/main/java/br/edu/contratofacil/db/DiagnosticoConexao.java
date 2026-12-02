package br.edu.contratofacil.db;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

/**
 * Diagnóstico somente leitura antes de iniciar o servidor local.
 * Valida o mesmo driver, ambiente, tabela e colunas utilizados na autenticação.
 * Não consulta senhas, não cria usuários e não modifica o banco.
 */
public final class DiagnosticoConexao {
    private DiagnosticoConexao() { }

    public static void verificar() throws SQLException {
        try (Connection c = Conexao.abrir();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT id, login, senha_hash, senha_salt, perfil FROM public.usuarios WHERE ativo = TRUE AND FALSE");
             ResultSet rs = ps.executeQuery()) {
            // A consulta retorna zero linhas, mas verifica permissões e estrutura.
        }
    }

    public static void main(String[] args) {
        try {
            verificar();
            System.out.println("PostgreSQL: conexao e estrutura de usuarios verificadas.");
        } catch (SQLException e) {
            String estado = e.getSQLState();
            if (estado == null || !estado.matches("[A-Z0-9]{5}")) estado = "XXXXX";
            System.err.println("PostgreSQL: falha SQLState=" + estado);
            System.exit(1);
        }
    }
}
