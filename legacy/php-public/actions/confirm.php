<?php
require "../../app/config/DB.php";

$db = DB::connect();
$stmt = $db->prepare("
  UPDATE appointments SET status='confirmed'
  WHERE id=?
");
$stmt->execute([$_GET['id']]);

header("Location: ../dashboard.php?page=staff-appointments");
